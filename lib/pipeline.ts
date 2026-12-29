import type { DataRepo } from "@/lib/db/repo";
import {
  normalizeStepStatus,
  type ElderRow,
  type MessageRow,
  type ProfileRow,
  type StepName,
} from "@/lib/db/types";
import { AppError } from "@/lib/server/api";
import { logWarn } from "@/lib/server/log";
import { SarvamError, SummaryResultSchema, type SarvamClients } from "@/lib/sarvam";
import type { ObjectStorage } from "@/lib/storage";
import { assertStoredFileAllowed } from "@/lib/upload-rules";

export interface PipelineDeps {
  repo: DataRepo;
  storage: ObjectStorage;
  sarvam: SarvamClients;
  now?: () => Date;
}

export class PipelineError extends Error {
  readonly status = 502;
  readonly code = "processing_failed";
  readonly step: StepName;

  constructor(step: StepName, message: string, cause?: unknown) {
    super(message);
    this.name = "PipelineError";
    this.step = step;
    this.cause = cause;
  }
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof SarvamError) return error.message.slice(0, 500);
  if (error instanceof AppError) return error.message.slice(0, 500);
  if (error instanceof Error && error.message.trim()) return error.message.slice(0, 500);
  return "Something went wrong while processing this message.";
}

function extensionFor(contentType: string): string {
  if (contentType.includes("wav")) return "wav";
  if (contentType.includes("ogg")) return "ogg";
  if (contentType.includes("mp4")) return "m4a";
  return "mp3";
}

function daysSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

/**
 * The message pipeline:
 * transcribe -> translate -> speak -> summarize/extract reminders -> Prism -> last_contact_at.
 *
 * Every step writes its status to messages.step_status. A retry skips steps that
 * are already "done"; a failed step is rerun. A message only becomes "ready"
 * after all six steps are done.
 */
export async function processMessage(messageId: string, deps: PipelineDeps): Promise<MessageRow> {
  const { repo, storage, sarvam } = deps;
  const now = deps.now ?? (() => new Date());

  const initial = await repo.getMessage(messageId);
  if (!initial) {
    throw new AppError("That message was not found.", { status: 404, code: "message_not_found" });
  }
  let message: MessageRow = initial;

  const elder: ElderRow | null = await repo.getElder(message.elder_id);
  if (!elder) {
    throw new AppError("That parent was not found.", { status: 404, code: "elder_not_found" });
  }
  const owner: ProfileRow | null = await repo.getProfile(elder.owner_id);
  if (!owner) {
    throw new AppError("That member profile was not found.", { status: 404, code: "profile_not_found" });
  }

  let steps = normalizeStepStatus(message.step_status);
  const allDone = Object.values(steps).every((status) => status === "done");
  if (message.status === "ready" && allDone) return message;

  message = await repo.updateMessage(message.id, {
    status: "processing",
    error: null,
    step_status: steps,
  });

  const save = async (patch: Parameters<DataRepo["updateMessage"]>[1]) => {
    message = await repo.updateMessage(message.id, { ...patch, step_status: steps });
    return message;
  };

  const runStep = async (step: StepName, work: () => Promise<void>): Promise<void> => {
    if (steps[step] === "done") return;
    steps = { ...steps, [step]: "pending" };
    await save({});

    try {
      await work();
      steps = { ...steps, [step]: "done" };
      await save({});
    } catch (error) {
      const safe = safeErrorMessage(error);
      steps = { ...steps, [step]: "failed" };
      await repo.updateMessage(message.id, {
        status: "failed",
        error: safe,
        step_status: steps,
      });
      logWarn("pipeline", "step failed", {
        messageId: message.id,
        step,
        providerStatus: error instanceof SarvamError ? error.providerStatus : undefined,
        providerCode: error instanceof SarvamError ? error.code : undefined,
      });
      throw new PipelineError(step, safe, error);
    }
  };

  const sourceLanguage = message.sender === "member" ? owner.language : elder.language;
  const targetLanguage = message.sender === "member" ? elder.language : owner.language;
  const memberFacingText = (): string =>
    message.sender === "member"
      ? message.transcript ?? ""
      : message.translated_text ?? message.transcript ?? "";

  // 1. transcribe -----------------------------------------------------------
  await runStep("transcribe", async () => {
    if (message.transcript?.trim()) return;
    if (!message.audio_path) {
      throw new AppError("This message has no audio or text to transcribe.", {
        status: 422,
        code: "missing_audio",
      });
    }
    const file = await storage.download(message.audio_path);
    assertStoredFileAllowed("message", file.contentType, file.bytes.length);
    const filename = message.audio_path.split("/").pop() || "note.webm";
    const result = await sarvam.saaras.transcribe({
      bytes: file.bytes,
      filename,
      contentType: file.contentType,
    });
    await save({ transcript: result.transcript });
  });

  // 2. translate ------------------------------------------------------------
  await runStep("translate", async () => {
    const sourceText = message.transcript?.trim();
    if (!sourceText) {
      throw new AppError("There is no transcript to translate.", {
        status: 422,
        code: "missing_transcript",
      });
    }
    if (sourceLanguage === targetLanguage) {
      await save({ translated_text: sourceText });
      return;
    }
    const result = await sarvam.mayura.translate({
      text: sourceText,
      sourceLanguageCode: sourceLanguage,
      targetLanguageCode: targetLanguage,
    });
    await save({ translated_text: result.translatedText });
  });

  // 3. speak (cloned voice if enabled, Bulbul otherwise) ---------------------
  await runStep("speak", async () => {
    const text = message.translated_text?.trim();
    if (!text) {
      throw new AppError("There is no translated text to speak.", {
        status: 422,
        code: "missing_translation",
      });
    }

    let speech: { bytes: Buffer; contentType: string } | null = null;
    if (message.sender === "member") {
      const voice = await repo.getVoiceByOwner(owner.id);
      if (voice) {
        try {
          speech = await sarvam.voiceCloning.synthesize({
            voiceId: voice.sarvam_voice_id,
            text,
            languageCode: targetLanguage,
          });
        } catch (error) {
          if (error instanceof SarvamError) {
            logWarn("pipeline", "cloned voice failed; falling back to Bulbul", {
              messageId: message.id,
              providerStatus: error.providerStatus,
              providerCode: error.code,
            });
          } else {
            throw error;
          }
        }
      }
    }

    if (!speech) {
      speech = await sarvam.bulbul.synthesize({
        text,
        languageCode: targetLanguage,
        voiceGender: "female",
      });
    }

    const path = `tts/${elder.id}/${message.id}.${extensionFor(speech.contentType)}`;
    await storage.upload(path, speech.bytes, speech.contentType);
    await save({ tts_audio_path: path });
  });

  // 4. summarize + extract reminders as validated JSON -----------------------
  await runStep("summarize", async () => {
    const openReminders = (await repo.listReminders(elder.id))
      .filter((reminder) => !reminder.done)
      .slice(0, 6)
      .map((reminder) => ({ text: reminder.text, dueDate: reminder.due_date }));

    const rawResult = await sarvam.sarvam105b.summarizeAndExtract({
      elderName: elder.name,
      relation: elder.relation,
      sender: message.sender,
      text: memberFacingText(),
      outputLanguage: owner.language,
      openReminders,
    });
    const parsedResult = SummaryResultSchema.safeParse(rawResult);
    if (!parsedResult.success) {
      throw new AppError("Sarvam's summary was not valid JSON in the expected shape. Retry this step.", {
        status: 502,
        code: "invalid_ai_json",
      });
    }
    const result = parsedResult.data;

    await save({ summary: result.summary });

    const existing = new Set(
      (await repo.listReminders(elder.id))
        .filter((reminder) => reminder.message_id === message.id)
        .map((reminder) => reminder.text.trim().toLowerCase()),
    );
    for (const reminder of result.reminders) {
      const key = reminder.text.trim().toLowerCase();
      if (!key || existing.has(key)) continue;
      await repo.createReminder({
        elder_id: elder.id,
        message_id: message.id,
        text: reminder.text.trim(),
        due_date: reminder.dueDate,
      });
      existing.add(key);
    }
  });

  // 5. Prism score ----------------------------------------------------------
  await runStep("prism", async () => {
    const openReminders = (await repo.listReminders(elder.id))
      .filter((reminder) => !reminder.done)
      .slice(0, 6)
      .map((reminder) => ({ text: reminder.text, dueDate: reminder.due_date }));

    const result = await sarvam.prism.scoreCall({
      elderName: elder.name,
      relation: elder.relation,
      daysSinceLastContact: daysSince(elder.last_contact_at, now()),
      sender: message.sender,
      text: memberFacingText(),
      summary: message.summary,
      openReminders,
    });
    await save({ prism_score: result.callToday });
  });

  // 6. last_contact_at ------------------------------------------------------
  await runStep("contact", async () => {
    await repo.updateElderLastContact(elder.id, now().toISOString());
  });

  return save({ status: "ready", error: null });
}
