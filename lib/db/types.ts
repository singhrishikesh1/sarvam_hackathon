import type { LanguageCode } from "@/lib/languages";

export type Sender = "member" | "elder";
export type MessageStatus = "pending" | "processing" | "ready" | "failed";

export const STEP_NAMES = [
  "transcribe",
  "translate",
  "speak",
  "summarize",
  "prism",
  "contact",
] as const;

export type StepName = (typeof STEP_NAMES)[number];
export type StepStatus = "pending" | "done" | "failed";
export type StepStatusMap = Record<StepName, StepStatus>;

export function defaultStepStatus(): StepStatusMap {
  return {
    transcribe: "pending",
    translate: "pending",
    speak: "pending",
    summarize: "pending",
    prism: "pending",
    contact: "pending",
  };
}

export function normalizeStepStatus(value: unknown): StepStatusMap {
  const base = defaultStepStatus();
  if (!value || typeof value !== "object") return base;
  for (const step of STEP_NAMES) {
    const status = (value as Record<string, unknown>)[step];
    if (status === "done" || status === "failed" || status === "pending") {
      base[step] = status;
    }
  }
  return base;
}

export interface ProfileRow {
  id: string;
  name: string;
  language: LanguageCode;
  created_at: string;
  updated_at: string;
}

export interface ElderRow {
  id: string;
  owner_id: string;
  name: string;
  relation: string;
  language: LanguageCode;
  last_contact_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ElderLinkRow {
  id: string;
  elder_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface MessageRow {
  id: string;
  elder_id: string;
  sender: Sender;
  audio_path: string | null;
  transcript: string | null;
  translated_text: string | null;
  tts_audio_path: string | null;
  summary: string | null;
  status: MessageStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
  step_status: StepStatusMap;
  prism_score: number | null;
  duration_seconds: number | null;
}

export interface ReminderRow {
  id: string;
  elder_id: string;
  message_id: string | null;
  text: string;
  due_date: string | null;
  done: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: string;
  elder_id: string;
  file_path: string;
  extracted_text: string | null;
  translated_text: string | null;
  audio_path: string | null;
  title: string;
  audio_duration: number | null;
  created_at: string;
}

export interface VoiceRow {
  id: string;
  owner_id: string;
  sarvam_voice_id: string;
  consent_at: string;
  audio_path: string | null;
  created_at: string;
}

export type ConsentSubject = "member" | "elder";

export interface ConsentRow {
  id: string;
  owner_id: string;
  elder_id: string | null;
  subject: ConsentSubject;
  version: string;
  granted_at: string;
  revoked_at: string | null;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
  limit: number;
  bucket: string;
}

export type NewProfile = Pick<ProfileRow, "id" | "name" | "language">;
export type ProfilePatch = Partial<Pick<ProfileRow, "name" | "language">>;

export type NewElder = Pick<ElderRow, "owner_id" | "name" | "relation" | "language"> & {
  last_contact_at?: string | null;
};

export type NewElderLink = Pick<ElderLinkRow, "elder_id" | "token_hash" | "expires_at">;

export type NewMessage = Pick<MessageRow, "elder_id" | "sender"> &
  Partial<
    Pick<
      MessageRow,
      | "audio_path"
      | "transcript"
      | "translated_text"
      | "tts_audio_path"
      | "summary"
      | "status"
      | "error"
      | "step_status"
      | "prism_score"
      | "duration_seconds"
    >
  >;

export type MessagePatch = Partial<
  Pick<
    MessageRow,
    | "audio_path"
    | "transcript"
    | "translated_text"
    | "tts_audio_path"
    | "summary"
    | "status"
    | "error"
    | "step_status"
    | "prism_score"
    | "duration_seconds"
  >
>;

export type NewReminder = Pick<ReminderRow, "elder_id" | "text"> & {
  message_id?: string | null;
  due_date?: string | null;
  done?: boolean;
};

export type ReminderPatch = Partial<Pick<ReminderRow, "text" | "due_date" | "done">>;

export type NewDocument = Pick<DocumentRow, "elder_id" | "file_path"> &
  Partial<
    Pick<
      DocumentRow,
      "extracted_text" | "translated_text" | "audio_path" | "title" | "audio_duration"
    >
  >;

export type NewVoice = Pick<VoiceRow, "owner_id" | "sarvam_voice_id" | "consent_at"> & {
  audio_path?: string | null;
};

export type NewConsent = {
  owner_id: string;
  elder_id?: string | null;
  subject: ConsentSubject;
  version: string;
};
