import { describe, expect, it } from "vitest";

import { MemoryRepo } from "@/lib/db/memory";
import { processMessage, PipelineError } from "@/lib/pipeline";
import { MemoryStorage } from "@/lib/storage";
import { fakeSarvam, NOW, seedFamily, seedMessage, unavailable } from "./helpers";

function deps(repo: MemoryRepo, storage: MemoryStorage, sarvam: ReturnType<typeof fakeSarvam>) {
  return { repo, storage, sarvam: sarvam.clients, now: () => NOW };
}

describe("message pipeline with mocked Sarvam", () => {
  it("runs all six steps for a member voice note and updates last_contact_at", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      audioPath: `messages/${owner.id}/note.webm`,
      durationSeconds: 14,
    });

    const result = await processMessage(message.id, deps(repo, storage, sarvam));

    expect(result.status).toBe("ready");
    expect(result.error).toBeNull();
    expect(Object.values(result.step_status)).toEqual(["done", "done", "done", "done", "done", "done"]);
    expect(result.transcript).toBe("Maa, did you take your medicine?");
    expect(result.translated_text).toBe("माँ, क्या आपने दवा ली?");
    expect(result.tts_audio_path).toBe(`tts/${elder.id}/${message.id}.mp3`);
    expect(storage.has(result.tts_audio_path!)).toBe(true);
    expect(result.summary).toContain("Maa took her medicine");
    expect(result.prism_score).toBeCloseTo(0.72, 2);

    expect(sarvam.saaras.transcribe).toHaveBeenCalledTimes(1);
    expect(sarvam.mayura.translate).toHaveBeenCalledWith(
      expect.objectContaining({ sourceLanguageCode: "en-IN", targetLanguageCode: "hi-IN" }),
    );
    expect(sarvam.bulbul.synthesize).toHaveBeenCalledTimes(1);
    expect(sarvam.sarvam105b.summarizeAndExtract).toHaveBeenCalledWith(
      expect.objectContaining({ sender: "member", outputLanguage: "en-IN", text: "Maa, did you take your medicine?" }),
    );
    expect(sarvam.prism.scoreCall).toHaveBeenCalledTimes(1);

    const updatedElder = await repo.getElder(elder.id);
    expect(updatedElder?.last_contact_at).toBe(NOW.toISOString());
    const reminders = await repo.listReminders(elder.id);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({
      message_id: message.id,
      text: "Ask how the doctor visit went",
      due_date: "2026-12-29",
      done: false,
    });
  });

  it("uses the owner's cloned voice for a member note when one is enabled", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    await repo.createVoice({
      owner_id: owner.id,
      sarvam_voice_id: "svc-test-voice",
      consent_at: NOW.toISOString(),
      audio_path: "voices/owner-1/consent.wav",
    });
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      audioPath: `messages/${owner.id}/note.webm`,
      durationSeconds: 14,
    });

    const result = await processMessage(message.id, deps(repo, storage, sarvam));

    expect(result.status).toBe("ready");
    expect(result.translated_text).toBe("माँ, क्या आपने दवा ली?");
    expect(sarvam.voiceCloning.synthesize).toHaveBeenCalledWith({
      voiceId: "svc-test-voice",
      text: "माँ, क्या आपने दवा ली?",
      languageCode: "hi-IN",
    });
    expect(sarvam.bulbul.synthesize).not.toHaveBeenCalled();
    expect(storage.has(result.tts_audio_path!)).toBe(true);
    expect((await repo.getElder(elder.id))?.last_contact_at).toBe(NOW.toISOString());
  });

  it("uses Bulbul for an elder reply even when the owner has a cloned voice", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    await repo.createVoice({
      owner_id: owner.id,
      sarvam_voice_id: "svc-test-voice",
      consent_at: NOW.toISOString(),
      audio_path: "voices/owner-1/consent.wav",
    });
    sarvam.saaras.transcribe.mockResolvedValueOnce({
      transcript: "हाँ बेटा, मैं ठीक हूँ।",
      languageCode: "hi-IN",
    });
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "elder",
      audioPath: `replies/${elder.id}/reply.webm`,
      durationSeconds: 9,
    });

    const result = await processMessage(message.id, deps(repo, storage, sarvam));

    expect(result.status).toBe("ready");
    expect(result.translated_text).toBe("Maa said she took her medicine.");
    expect(sarvam.mayura.translate).toHaveBeenCalledWith(
      expect.objectContaining({ sourceLanguageCode: "hi-IN", targetLanguageCode: "en-IN" }),
    );
    expect(sarvam.voiceCloning.synthesize).not.toHaveBeenCalled();
    expect(sarvam.bulbul.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Maa said she took her medicine.", languageCode: "en-IN" }),
    );
    expect(storage.has(result.tts_audio_path!)).toBe(true);
    expect((await repo.getElder(elder.id))?.last_contact_at).toBe(NOW.toISOString());
  });

  it("falls back to Bulbul if the cloned voice fails", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    await repo.createVoice({
      owner_id: owner.id,
      sarvam_voice_id: "svc-broken",
      consent_at: NOW.toISOString(),
    });
    sarvam.voiceCloning.synthesize.mockRejectedValueOnce(unavailable("voice-cloning" as never));
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      audioPath: `messages/${owner.id}/note.webm`,
    });

    const result = await processMessage(message.id, deps(repo, storage, sarvam));
    expect(result.status).toBe("ready");
    expect(sarvam.voiceCloning.synthesize).toHaveBeenCalledTimes(1);
    expect(sarvam.bulbul.synthesize).toHaveBeenCalledTimes(1);
  });

  it("saves a failed step and retries only that step, without paying for transcription again", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      audioPath: `messages/${owner.id}/note.webm`,
    });
    sarvam.mayura.translate.mockRejectedValueOnce(unavailable("mayura"));

    await expect(processMessage(message.id, deps(repo, storage, sarvam))).rejects.toBeInstanceOf(PipelineError);

    const failed = await repo.getMessage(message.id);
    expect(failed?.status).toBe("failed");
    expect(failed?.error).toContain("Sarvam is having trouble");
    expect(failed?.step_status).toMatchObject({
      transcribe: "done",
      translate: "failed",
      speak: "pending",
      summarize: "pending",
      prism: "pending",
      contact: "pending",
    });
    expect(failed?.transcript).toBe("Maa, did you take your medicine?");
    expect(failed?.translated_text).toBeNull();
    expect(failed?.tts_audio_path).toBeNull();
    expect((await repo.getElder(elder.id))?.last_contact_at).toBeNull();
    expect(await repo.listReminders(elder.id)).toHaveLength(0);
    expect(sarvam.prism.scoreCall).not.toHaveBeenCalled();

    const retried = await processMessage(message.id, deps(repo, storage, sarvam));

    expect(retried.status).toBe("ready");
    expect(retried.error).toBeNull();
    expect(Object.values(retried.step_status)).toEqual(["done", "done", "done", "done", "done", "done"]);
    expect(sarvam.saaras.transcribe).toHaveBeenCalledTimes(1);
    expect(sarvam.mayura.translate).toHaveBeenCalledTimes(2);
    expect(sarvam.bulbul.synthesize).toHaveBeenCalledTimes(1);
    expect(sarvam.sarvam105b.summarizeAndExtract).toHaveBeenCalledTimes(1);
    expect(sarvam.prism.scoreCall).toHaveBeenCalledTimes(1);
    expect((await repo.getElder(elder.id))?.last_contact_at).toBe(NOW.toISOString());
    expect(await repo.listReminders(elder.id)).toHaveLength(1);
  });

  it("rejects invalid JSON from the summarizer and retries that step", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { owner, elder } = await seedFamily(repo);
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      audioPath: `messages/${owner.id}/note.webm`,
    });
    sarvam.sarvam105b.summarizeAndExtract.mockResolvedValueOnce({
      summary: 42,
      reminders: "not-an-array",
    } as never);

    await expect(processMessage(message.id, deps(repo, storage, sarvam))).rejects.toBeInstanceOf(PipelineError);

    const failed = await repo.getMessage(message.id);
    expect(failed?.status).toBe("failed");
    expect(failed?.error).toContain("not valid JSON");
    expect(failed?.step_status).toMatchObject({
      transcribe: "done",
      translate: "done",
      speak: "done",
      summarize: "failed",
      prism: "pending",
      contact: "pending",
    });
    expect(await repo.listReminders(elder.id)).toHaveLength(0);
    expect(sarvam.prism.scoreCall).not.toHaveBeenCalled();
    expect((await repo.getElder(elder.id))?.last_contact_at).toBeNull();

    const retried = await processMessage(message.id, deps(repo, storage, sarvam));
    expect(retried.status).toBe("ready");
    expect(sarvam.saaras.transcribe).toHaveBeenCalledTimes(1);
    expect(sarvam.mayura.translate).toHaveBeenCalledTimes(1);
    expect(sarvam.bulbul.synthesize).toHaveBeenCalledTimes(1);
    expect(sarvam.sarvam105b.summarizeAndExtract).toHaveBeenCalledTimes(2);
    expect(sarvam.prism.scoreCall).toHaveBeenCalledTimes(1);
    expect(await repo.listReminders(elder.id)).toHaveLength(1);
  });

  it("skips transcription for a written note and still runs the rest of the pipeline", async () => {
    const repo = new MemoryRepo();
    const storage = new MemoryStorage();
    const sarvam = fakeSarvam();
    const { elder } = await seedFamily(repo);
    const message = await seedMessage(repo, storage, {
      elderId: elder.id,
      sender: "member",
      transcript: "Maa, did you eat lunch?",
    });

    const result = await processMessage(message.id, deps(repo, storage, sarvam));
    expect(result.status).toBe("ready");
    expect(sarvam.saaras.transcribe).not.toHaveBeenCalled();
    expect(result.transcript).toBe("Maa, did you eat lunch?");
    expect(result.translated_text).toBe("माँ, क्या आपने दवा ली?");
    expect(result.tts_audio_path).toBeTruthy();
  });
});
