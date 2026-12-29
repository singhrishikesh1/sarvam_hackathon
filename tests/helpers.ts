import { vi } from "vitest";

import type { DataRepo } from "@/lib/db/repo";
import { MemoryRepo } from "@/lib/db/memory";
import type { ElderRow, MessageRow, ProfileRow } from "@/lib/db/types";
import type { SarvamClients } from "@/lib/sarvam";
import { SarvamError } from "@/lib/sarvam/http";
import { MemoryStorage } from "@/lib/storage";

export const NOW = new Date("2026-12-26T12:00:00.000Z");

export async function seedFamily(repo: MemoryRepo): Promise<{
  owner: ProfileRow;
  elder: ElderRow;
}> {
  const owner = await repo.getOrCreateProfile({
    id: "owner-1",
    name: "Rishikesh Singh",
    language: "en-IN",
  });
  const elder = await repo.createElder({
    owner_id: owner.id,
    name: "Sunita Sharma",
    relation: "Maa",
    language: "hi-IN",
  });
  return { owner, elder };
}

export function fakeSarvam() {
  const saaras = {
    transcribe: vi.fn(async () => ({
      transcript: "Maa, did you take your medicine?",
      languageCode: "en-IN",
    })),
  };
  const mayura = {
    translate: vi.fn(
      async (input: { text: string; sourceLanguageCode: string; targetLanguageCode: string }) => ({
        translatedText:
          input.targetLanguageCode === "hi-IN"
            ? "माँ, क्या आपने दवा ली?"
            : "Maa said she took her medicine.",
        sourceLanguageCode: input.sourceLanguageCode,
      }),
    ),
  };
  const bulbul = {
    synthesize: vi.fn(async () => ({
      bytes: Buffer.from("bulbul-mp3"),
      contentType: "audio/mpeg",
    })),
  };
  const sarvam105b = {
    summarizeAndExtract: vi.fn(async () => ({
      summary: "Maa took her medicine and has a doctor visit on Tuesday.",
      reminders: [{ text: "Ask how the doctor visit went", dueDate: "2026-12-29" }],
    })),
  };
  const prism = {
    scoreCall: vi.fn(async () => ({
      callToday: 0.72,
      action: "send_voice_note" as const,
      confidence: 0.61,
    })),
  };
  const voiceCloning = {
    createVoice: vi.fn(),
    synthesize: vi.fn(async () => ({
      bytes: Buffer.from("cloned-mp3"),
      contentType: "audio/mpeg",
    })),
    deleteVoice: vi.fn(),
  };
  const clients = {
    saaras,
    mayura,
    bulbul,
    sarvam105b,
    prism,
    documentAi: { parse: vi.fn() },
    dictate: { transcribe: vi.fn() },
    tokenFactory: { starters: vi.fn() },
    voiceCloning,
  } as unknown as SarvamClients;

  return { clients, saaras, mayura, bulbul, sarvam105b, prism, voiceCloning };
}

export async function seedMessage(
  repo: MemoryRepo,
  storage: MemoryStorage,
  input: {
    elderId: string;
    sender: "member" | "elder";
    audioPath?: string;
    transcript?: string;
    durationSeconds?: number;
  },
): Promise<MessageRow> {
  if (input.audioPath) {
    await storage.upload(input.audioPath, Buffer.from("audio-bytes"), "audio/webm");
  }
  return repo.createMessage({
    elder_id: input.elderId,
    sender: input.sender,
    audio_path: input.audioPath ?? null,
    transcript: input.transcript ?? null,
    duration_seconds: input.durationSeconds ?? 12,
    status: "pending",
  });
}

export function unavailable(product: "mayura" | "sarvam-105b" = "mayura"): SarvamError {
  return new SarvamError({
    message: "Sarvam is having trouble right now. Please try again in a moment.",
    status: 502,
    code: "sarvam_unavailable",
    product,
    providerStatus: 503,
  });
}
