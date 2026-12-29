/**
 * Aangan browser API client.
 *
 * Every screen imports this file. The exported types and function names are the
 * shared contract: the bodies below call the Next.js routes, which talk to
 * Supabase and Sarvam. Components never fetch or touch storage directly.
 */
import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

import type { LampState } from "@/lib/lamp";
import type { LanguageCode } from "@/lib/languages";

// ---------------------------------------------------------------------------
// Public types (kept from the frontend contract; only optional fields added)
// ---------------------------------------------------------------------------
export type { LanguageCode, LampState };

export interface Profile {
  id: string;
  name: string;
  email: string;
  languageCode: LanguageCode;
}

export interface Elder {
  id: string;
  name: string;
  /** What the member calls them: Maa, Papa, Amma… */
  relationship: string;
  languageCode: LanguageCode;
  /** Only populated in the createElder response; only the hash is stored. */
  token: string;
  lastExchangeAt: string | null;
  createdAt: string;
}

export interface ElderSummary extends Elder {
  lamp: LampState;
  lastMessagePreview: string | null;
  openReminderCount: number;
  /** Sarvam Prism call-today probability from the latest message, 0..1. */
  callToday: number | null;
}

export type MessageKind = "voice" | "text" | "reply";

export interface Message {
  id: string;
  elderId: string;
  sender: "member" | "elder";
  kind: MessageKind;
  /** What the member reads: their own words, or the elder's reply in the member's language. */
  text: string;
  /** The same message on the elder's side (translated), when there is one. */
  otherText?: string;
  createdAt: string;
  audioDuration?: number;
  audioUrl?: string;
  summary?: string;
  /** Sarvam Prism call-today probability, 0..1. */
  callToday?: number;
}

export interface Reminder {
  id: string;
  elderId: string;
  text: string;
  dueDate: string | null;
  done: boolean;
}

export interface DocumentResult {
  id: string;
  elderId: string;
  title: string;
  translatedText: string;
  originalText: string;
  audioDuration: number;
  audioUrl?: string;
  createdAt: string;
}

export interface ElderDetail {
  elder: Elder;
  lamp: LampState;
  messages: Message[];
  reminders: Reminder[];
  documents: DocumentResult[];
}

export interface PublicMessage {
  id: string;
  text: string;
  audioDuration?: number;
  audioUrl?: string;
  createdAt: string;
}

export interface ElderPublicView {
  elder: Pick<Elder, "name" | "relationship" | "languageCode">;
  member: Pick<Profile, "name">;
  consentGranted: boolean;
  messages: PublicMessage[];
  documents: Pick<DocumentResult, "id" | "title" | "translatedText" | "audioDuration" | "audioUrl" | "createdAt">[];
}

export interface ConsentState {
  granted: boolean;
  version: string | null;
  grantedAt: string | null;
  currentVersion: string;
}

export interface ElderLinkResult {
  token: string;
  url: string;
  expiresAt: string;
}

export interface VoiceProfile {
  status: "none" | "ready";
  createdAt: string | null;
}

export interface NewElderInput {
  name: string;
  relationship: string;
  languageCode: LanguageCode;
}

export interface MemberMessageInput {
  kind: "voice" | "text";
  text?: string;
  audioDuration?: number;
  /** The recording to upload straight to Storage when kind is "voice". */
  audioBlob?: Blob;
}

export interface CreateVoiceInput {
  consentAccepted: boolean;
  audioDuration: number;
  audioBlob?: Blob;
}

export interface DocumentUploadTarget {
  elderId?: string;
  token?: string;
}

export class ApiError extends Error {
  readonly code: string;

  constructor(message: string, code = "api_error") {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

export const PENDING_PROFILE_ID = "pending";

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------
interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

async function apiFetch<T>(
  path: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      credentials: "include",
      headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError("Couldn't reach Aangan. Check your connection and try again.", "network_error");
  }

  if (response.status === 204) return undefined as T;

  const data = (await response.json().catch(() => null)) as (T & ApiErrorBody) | null;
  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(
      error?.message || "Something went wrong. Please try again.",
      error?.code || `http_${response.status}`,
    );
  }
  if (data === null) throw new ApiError("Aangan returned an empty response.", "empty_response");
  return data as T;
}

function uploadContentType(kind: UploadKind, file: Blob): string {
  const base = file.type.split(";")[0]?.trim().toLowerCase();
  if (base) return base;
  if (kind === "document") return "application/octet-stream";
  return "audio/webm";
}

type UploadKind = "message" | "reply" | "voice" | "document" | "dictate";

async function uploadToSignedUrl(
  kind: UploadKind,
  file: Blob,
  target: { elderId?: string; token?: string } = {},
): Promise<string> {
  const contentType = uploadContentType(kind, file);
  const sign = await apiFetch<{ bucket: string; path: string; token: string }>("/api/uploads/sign", {
    method: "POST",
    body: {
      kind,
      contentType,
      size: file.size,
      ...(target.elderId ? { elderId: target.elderId } : {}),
      ...(target.token ? { token: target.token } : {}),
    },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new ApiError(
      "Storage isn't configured in this build. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      "storage_not_configured",
    );
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.storage
    .from(sign.bucket)
    .uploadToSignedUrl(sign.path, sign.token, file, {
      contentType,
      upsert: false,
    });
  if (error) {
    throw new ApiError("The file couldn't be uploaded. Please try again.", "upload_failed");
  }
  return sign.path;
}

// ---------------------------------------------------------------------------
// Auth and profile
// ---------------------------------------------------------------------------
export async function signIn(email: string, nextPath?: string): Promise<Profile> {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new ApiError("Enter a valid email address, for example you@example.com.", "invalid_email");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new ApiError(
      "Sign-in isn't configured in this build. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      "supabase_not_configured",
    );
  }
  // Browser PKCE: the verifier lives in a cookie, so /auth/callback can
  // exchange the magic-link code for a session on the server.
  const supabase = createBrowserClient(url, anonKey);
  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") && !nextPath.startsWith("/login")
      ? nextPath
      : null;
  const callback = `${window.location.origin}/auth/callback${safeNext ? `?next=${encodeURIComponent(safeNext)}` : ""}`;
  const { error } = await supabase.auth.signInWithOtp({
    email: clean,
    options: { emailRedirectTo: callback },
  });
  if (error) {
    throw new ApiError("We couldn't send the sign-in link. Try again in a moment.", "sign_in_failed");
  }
  return { id: PENDING_PROFILE_ID, name: "", email: clean, languageCode: "en-IN" };
}

export async function signOut(): Promise<void> {
  await apiFetch<{ ok: true }>("/api/auth/sign-out", { method: "POST" });
}

export async function getProfile(): Promise<Profile> {
  const data = await apiFetch<{ profile: Profile }>("/api/profile");
  return data.profile;
}

export async function updateProfile(input: { languageCode: LanguageCode }): Promise<Profile> {
  const data = await apiFetch<{ profile: Profile }>("/api/profile", {
    method: "PATCH",
    body: { languageCode: input.languageCode },
  });
  return data.profile;
}

export async function deleteAccount(): Promise<void> {
  await apiFetch<{ ok: true }>("/api/account", { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Consent and private links
// ---------------------------------------------------------------------------
export async function getMemberConsent(): Promise<ConsentState> {
  const data = await apiFetch<{ consent: ConsentState }>("/api/consent/member");
  return data.consent;
}

export async function acceptMemberConsent(version: string): Promise<ConsentState> {
  const data = await apiFetch<{ consent: ConsentState }>("/api/consent/member", {
    method: "POST",
    body: { version, accepted: true },
  });
  return data.consent;
}

export async function acceptElderConsent(token: string, version: string): Promise<void> {
  await apiFetch<{ consentGranted: true }>(`/api/e/${encodeURIComponent(token)}/consent`, {
    method: "POST",
    body: { version, accepted: true },
  });
}

export async function regenerateElderLink(elderId: string): Promise<ElderLinkResult> {
  return apiFetch<ElderLinkResult>(`/api/elders/${encodeURIComponent(elderId)}/link`, {
    method: "POST",
  });
}

export async function revokeElderLink(elderId: string): Promise<void> {
  await apiFetch<{ revoked: true }>(`/api/elders/${encodeURIComponent(elderId)}/link`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Elders
// ---------------------------------------------------------------------------
export async function listElders(): Promise<ElderSummary[]> {
  const data = await apiFetch<{ elders: ElderSummary[] }>("/api/elders");
  return data.elders;
}

export async function getElder(elderId: string): Promise<ElderDetail> {
  const data = await apiFetch<{ elder: ElderDetail }>(`/api/elders/${encodeURIComponent(elderId)}`);
  return data.elder;
}

export async function createElder(input: NewElderInput): Promise<ElderDetail> {
  const data = await apiFetch<{ elder: ElderDetail }>("/api/elders", {
    method: "POST",
    body: input,
  });
  return data.elder;
}

// ---------------------------------------------------------------------------
// Messages, starters and dictate
// ---------------------------------------------------------------------------
export async function sendMemberMessage(
  elderId: string,
  input: MemberMessageInput,
): Promise<Message> {
  let audioPath: string | undefined;
  if (input.kind === "voice") {
    if (!input.audioBlob) throw new ApiError("Record a voice note first.", "missing_audio");
    audioPath = await uploadToSignedUrl("message", input.audioBlob, { elderId });
  }

  const created = await apiFetch<{ message: Message }>("/api/messages", {
    method: "POST",
    body: {
      elderId,
      kind: input.kind,
      ...(input.kind === "text" ? { text: input.text ?? "" } : {}),
      ...(audioPath ? { audioPath } : {}),
      ...(input.audioDuration !== undefined ? { audioDuration: input.audioDuration } : {}),
    },
  });

  const processed = await apiFetch<{ message: Message }>(
    `/api/messages/${encodeURIComponent(created.message.id)}/process`,
    { method: "POST" },
  );
  return processed.message;
}

export async function sendElderReply(
  token: string,
  audioBlob?: Blob,
  audioDuration?: number,
): Promise<Message> {
  if (!audioBlob) throw new ApiError("Record a reply first.", "missing_audio");
  const audioPath = await uploadToSignedUrl("reply", audioBlob, { token });
  const data = await apiFetch<{ message: Message }>(
    `/api/e/${encodeURIComponent(token)}/reply`,
    {
      method: "POST",
      body: { audioPath, audioDuration: audioDuration ?? 1 },
    },
  );
  return data.message;
}

export async function getStarters(elderId: string): Promise<string[]> {
  const data = await apiFetch<{ starters: string[] }>("/api/starters", {
    method: "POST",
    body: { elderId },
  });
  return data.starters;
}

export async function dictate(audioDuration: number, audioBlob?: Blob): Promise<string> {
  if (!audioBlob) throw new ApiError("Record a note first.", "missing_audio");
  const audioPath = await uploadToSignedUrl("dictate", audioBlob);
  const data = await apiFetch<{ text: string }>("/api/dictate", {
    method: "POST",
    body: { audioPath, audioDuration },
  });
  return data.text;
}

// ---------------------------------------------------------------------------
// Reminders and papers
// ---------------------------------------------------------------------------
export async function setReminderDone(reminderId: string, done: boolean): Promise<Reminder> {
  const data = await apiFetch<{ reminder: Reminder }>(
    `/api/reminders/${encodeURIComponent(reminderId)}`,
    { method: "PATCH", body: { done } },
  );
  return data.reminder;
}

export async function uploadDocument(
  target: DocumentUploadTarget,
  file: File,
): Promise<DocumentResult> {
  if (!file) throw new ApiError("Choose a photo or PDF first.", "missing_file");
  const filePath = await uploadToSignedUrl("document", file, {
    ...(target.token ? { token: target.token } : {}),
    ...(target.elderId ? { elderId: target.elderId } : {}),
  });
  const data = await apiFetch<{ document: DocumentResult }>("/api/documents", {
    method: "POST",
    body: {
      ...(target.token ? { token: target.token } : {}),
      ...(target.elderId ? { elderId: target.elderId } : {}),
      filePath,
      title: file.name.replace(/\.[^.]+$/, "") || "Paper",
    },
  });
  return data.document;
}

// ---------------------------------------------------------------------------
// Public elder link
// ---------------------------------------------------------------------------
export async function getElderByToken(token: string): Promise<ElderPublicView> {
  const data = await apiFetch<{ view: ElderPublicView }>(
    `/api/e/${encodeURIComponent(token)}`,
  );
  return data.view;
}

// ---------------------------------------------------------------------------
// Voice
// ---------------------------------------------------------------------------
export async function getVoice(): Promise<VoiceProfile> {
  const data = await apiFetch<{ voice: VoiceProfile }>("/api/voice");
  return data.voice;
}

export async function createVoice(input: CreateVoiceInput): Promise<VoiceProfile> {
  if (!input.audioBlob) throw new ApiError("Record the consent sentence first.", "missing_audio");
  const audioPath = await uploadToSignedUrl("voice", input.audioBlob);
  const data = await apiFetch<{ voice: VoiceProfile }>("/api/voice", {
    method: "POST",
    body: {
      audioPath,
      durationSeconds: input.audioDuration,
      consentAccepted: input.consentAccepted,
    },
  });
  return data.voice;
}

export async function deleteVoice(): Promise<VoiceProfile> {
  const data = await apiFetch<{ voice: VoiceProfile }>("/api/voice", { method: "DELETE" });
  return data.voice;
}

/** Kept for the shared contract; the real backend needs no local reset. */
export async function resetMockData(): Promise<void> {
  // Intentionally empty. Data now lives in Supabase.
}
