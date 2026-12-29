import { randomUUID } from "node:crypto";

import { AppError } from "@/lib/server/api";
import type { DataRepo } from "./repo";
import {
  defaultStepStatus,
  normalizeStepStatus,
  type ConsentRow,
  type DocumentRow,
  type ElderLinkRow,
  type ElderRow,
  type MessagePatch,
  type MessageRow,
  type NewConsent,
  type NewDocument,
  type NewElder,
  type NewElderLink,
  type NewMessage,
  type NewProfile,
  type NewReminder,
  type NewVoice,
  type ProfilePatch,
  type ProfileRow,
  type RateLimitResult,
  type ReminderPatch,
  type ReminderRow,
  type VoiceRow,
} from "./types";

interface MemoryState {
  profiles: ProfileRow[];
  elders: ElderRow[];
  elderLinks: ElderLinkRow[];
  messages: MessageRow[];
  reminders: ReminderRow[];
  documents: DocumentRow[];
  voices: VoiceRow[];
  consents: ConsentRow[];
}

const nowIso = () => new Date().toISOString();

function notFound(label: string): never {
  throw new AppError(`${label} was not found.`, { status: 404, code: "not_found" });
}

function applyDefined<T extends object>(target: T, patch: Partial<T>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) (target as Record<string, unknown>)[key] = value;
  }
}

/** In-memory repository for pipeline and security tests. */
export class MemoryRepo implements DataRepo {
  private state: MemoryState = {
    profiles: [],
    elders: [],
    elderLinks: [],
    messages: [],
    reminders: [],
    documents: [],
    voices: [],
    consents: [],
  };
  private readonly rateLimits = new Map<
    string,
    { windowStart: number; count: number; resetAt: number }
  >();

  constructor(private readonly now: () => Date = () => new Date()) {}

  private nowIso(): string {
    return this.now().toISOString();
  }

  async getProfile(id: string): Promise<ProfileRow | null> {
    return this.state.profiles.find((profile) => profile.id === id) ?? null;
  }

  async getOrCreateProfile(input: NewProfile): Promise<ProfileRow> {
    const existing = await this.getProfile(input.id);
    if (existing) return existing;
    const now = nowIso();
    const profile: ProfileRow = {
      ...input,
      created_at: now,
      updated_at: now,
    };
    this.state.profiles.push(profile);
    return profile;
  }

  async updateProfile(id: string, patch: ProfilePatch): Promise<ProfileRow> {
    const profile = this.state.profiles.find((item) => item.id === id) ?? notFound("Profile");
    applyDefined(profile, patch);
    profile.updated_at = nowIso();
    return profile;
  }

  async deleteProfile(id: string): Promise<void> {
    const elderIds = this.state.elders.filter((elder) => elder.owner_id === id).map((elder) => elder.id);
    this.state.profiles = this.state.profiles.filter((profile) => profile.id !== id);
    this.state.elders = this.state.elders.filter((elder) => elder.owner_id !== id);
    this.state.elderLinks = this.state.elderLinks.filter((link) => !elderIds.includes(link.elder_id));
    this.state.messages = this.state.messages.filter((message) => !elderIds.includes(message.elder_id));
    this.state.reminders = this.state.reminders.filter((reminder) => !elderIds.includes(reminder.elder_id));
    this.state.documents = this.state.documents.filter((document) => !elderIds.includes(document.elder_id));
    this.state.voices = this.state.voices.filter((voice) => voice.owner_id !== id);
  }

  async listElders(ownerId: string): Promise<ElderRow[]> {
    return this.state.elders
      .filter((elder) => elder.owner_id === ownerId)
      .sort((a, b) => (b.last_contact_at ?? "").localeCompare(a.last_contact_at ?? ""));
  }

  async getElder(id: string): Promise<ElderRow | null> {
    return this.state.elders.find((elder) => elder.id === id) ?? null;
  }

  async createElder(input: NewElder): Promise<ElderRow> {
    const now = nowIso();
    const elder: ElderRow = {
      id: randomUUID(),
      owner_id: input.owner_id,
      name: input.name,
      relation: input.relation,
      language: input.language,
      last_contact_at: input.last_contact_at ?? null,
      created_at: now,
      updated_at: now,
    };
    this.state.elders.push(elder);
    return elder;
  }

  async updateElderLastContact(id: string, at: string): Promise<void> {
    const elder = this.state.elders.find((item) => item.id === id) ?? notFound("Elder");
    elder.last_contact_at = at;
    elder.updated_at = nowIso();
  }

  async createElderLink(input: NewElderLink): Promise<ElderLinkRow> {
    const link: ElderLinkRow = {
      id: randomUUID(),
      elder_id: input.elder_id,
      token_hash: input.token_hash,
      expires_at: input.expires_at,
      revoked_at: null,
      created_at: nowIso(),
    };
    this.state.elderLinks.push(link);
    return link;
  }

  async findActiveLinkByTokenHash(tokenHash: string, now: string): Promise<ElderLinkRow | null> {
    return (
      this.state.elderLinks.find(
        (link) =>
          link.token_hash === tokenHash &&
          link.revoked_at === null &&
          new Date(link.expires_at).getTime() > new Date(now).getTime(),
      ) ?? null
    );
  }

  async listMessages(elderId: string): Promise<MessageRow[]> {
    return this.state.messages
      .filter((message) => message.elder_id === elderId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async getMessage(id: string): Promise<MessageRow | null> {
    return this.state.messages.find((message) => message.id === id) ?? null;
  }

  async createMessage(input: NewMessage): Promise<MessageRow> {
    const now = nowIso();
    const message: MessageRow = {
      id: randomUUID(),
      elder_id: input.elder_id,
      sender: input.sender,
      audio_path: input.audio_path ?? null,
      transcript: input.transcript ?? null,
      translated_text: input.translated_text ?? null,
      tts_audio_path: input.tts_audio_path ?? null,
      summary: input.summary ?? null,
      status: input.status ?? "pending",
      error: input.error ?? null,
      created_at: now,
      updated_at: now,
      step_status: normalizeStepStatus(input.step_status ?? defaultStepStatus()),
      prism_score: input.prism_score ?? null,
      duration_seconds: input.duration_seconds ?? null,
    };
    this.state.messages.push(message);
    return message;
  }

  async updateMessage(id: string, patch: MessagePatch): Promise<MessageRow> {
    const message = this.state.messages.find((item) => item.id === id) ?? notFound("Message");
    applyDefined(message, patch);
    if (patch.step_status !== undefined) {
      message.step_status = normalizeStepStatus(patch.step_status);
    }
    message.updated_at = nowIso();
    return message;
  }

  async listReminders(elderId: string): Promise<ReminderRow[]> {
    return this.state.reminders
      .filter((reminder) => reminder.elder_id === elderId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async getReminder(id: string): Promise<ReminderRow | null> {
    return this.state.reminders.find((reminder) => reminder.id === id) ?? null;
  }

  async createReminder(input: NewReminder): Promise<ReminderRow> {
    const now = nowIso();
    const reminder: ReminderRow = {
      id: randomUUID(),
      elder_id: input.elder_id,
      message_id: input.message_id ?? null,
      text: input.text,
      due_date: input.due_date ?? null,
      done: input.done ?? false,
      created_at: now,
      updated_at: now,
    };
    this.state.reminders.push(reminder);
    return reminder;
  }

  async updateReminder(id: string, patch: ReminderPatch): Promise<ReminderRow> {
    const reminder = this.state.reminders.find((item) => item.id === id) ?? notFound("Reminder");
    applyDefined(reminder, patch);
    reminder.updated_at = nowIso();
    return reminder;
  }

  async listDocuments(elderId: string): Promise<DocumentRow[]> {
    return this.state.documents
      .filter((document) => document.elder_id === elderId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getDocument(id: string): Promise<DocumentRow | null> {
    return this.state.documents.find((document) => document.id === id) ?? null;
  }

  async createDocument(input: NewDocument): Promise<DocumentRow> {
    const document: DocumentRow = {
      id: randomUUID(),
      elder_id: input.elder_id,
      file_path: input.file_path,
      extracted_text: input.extracted_text ?? null,
      translated_text: input.translated_text ?? null,
      audio_path: input.audio_path ?? null,
      title: input.title ?? "Paper",
      audio_duration: input.audio_duration ?? null,
      created_at: nowIso(),
    };
    this.state.documents.push(document);
    return document;
  }

  async getVoiceByOwner(ownerId: string): Promise<VoiceRow | null> {
    return this.state.voices.find((voice) => voice.owner_id === ownerId) ?? null;
  }

  async createVoice(input: NewVoice): Promise<VoiceRow> {
    const voice: VoiceRow = {
      id: randomUUID(),
      owner_id: input.owner_id,
      sarvam_voice_id: input.sarvam_voice_id,
      consent_at: input.consent_at,
      audio_path: input.audio_path ?? null,
      created_at: nowIso(),
    };
    this.state.voices = this.state.voices.filter((item) => item.owner_id !== input.owner_id);
    this.state.voices.push(voice);
    return voice;
  }

  async deleteVoiceByOwner(ownerId: string): Promise<void> {
    this.state.voices = this.state.voices.filter((voice) => voice.owner_id !== ownerId);
  }

  async listStoragePathsForOwner(ownerId: string): Promise<string[]> {
    const elderIds = this.state.elders.filter((elder) => elder.owner_id === ownerId).map((elder) => elder.id);
    const paths: string[] = [];
    for (const message of this.state.messages) {
      if (!elderIds.includes(message.elder_id)) continue;
      if (message.audio_path) paths.push(message.audio_path);
      if (message.tts_audio_path) paths.push(message.tts_audio_path);
    }
    for (const document of this.state.documents) {
      if (!elderIds.includes(document.elder_id)) continue;
      paths.push(document.file_path);
      if (document.audio_path) paths.push(document.audio_path);
    }
    for (const voice of this.state.voices) {
      if (voice.owner_id === ownerId && voice.audio_path) paths.push(voice.audio_path);
    }
    return Array.from(new Set(paths));
  }
  async revokeElderLinks(elderId: string, at: string): Promise<number> {
    let revoked = 0;
    for (const link of this.state.elderLinks) {
      if (link.elder_id === elderId && link.revoked_at === null) {
        link.revoked_at = at;
        revoked += 1;
      }
    }
    return revoked;
  }

  async getConsent(
    ownerId: string,
    elderId: string | null,
    subject: "member" | "elder",
  ): Promise<ConsentRow | null> {
    return (
      this.state.consents
        .filter(
          (consent) =>
            consent.owner_id === ownerId &&
            consent.subject === subject &&
            (subject === "member" ? consent.elder_id === null : consent.elder_id === elderId) &&
            consent.revoked_at === null,
        )
        .sort((a, b) => b.granted_at.localeCompare(a.granted_at))[0] ?? null
    );
  }

  async grantConsent(input: NewConsent): Promise<ConsentRow> {
    const now = this.nowIso();
    const elderId = input.subject === "elder" ? input.elder_id ?? null : null;
    for (const consent of this.state.consents) {
      if (
        consent.owner_id === input.owner_id &&
        consent.subject === input.subject &&
        consent.elder_id === elderId &&
        consent.revoked_at === null
      ) {
        consent.revoked_at = now;
      }
    }
    const consent: ConsentRow = {
      id: randomUUID(),
      owner_id: input.owner_id,
      elder_id: elderId,
      subject: input.subject,
      version: input.version,
      granted_at: now,
      revoked_at: null,
    };
    this.state.consents.push(consent);
    return consent;
  }

  async consumeRateLimit(input: {
    bucket: string;
    limit: number;
    windowSeconds: number;
  }): Promise<RateLimitResult> {
    const windowMs = input.windowSeconds * 1000;
    const now = this.now().getTime();
    const windowStart = Math.floor(now / windowMs) * windowMs;
    const resetAt = windowStart + windowMs;
    const existing = this.rateLimits.get(input.bucket);
    const current =
      existing && existing.windowStart === windowStart
        ? existing
        : { windowStart, count: 0, resetAt };
    current.count += 1;
    this.rateLimits.set(input.bucket, current);
    return {
      allowed: current.count <= input.limit,
      remaining: Math.max(0, input.limit - current.count),
      resetAt: new Date(resetAt).toISOString(),
      limit: input.limit,
      bucket: input.bucket,
    };
  }

}
