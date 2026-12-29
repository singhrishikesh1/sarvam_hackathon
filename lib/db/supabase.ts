import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@/lib/server/api";
import { logError } from "@/lib/server/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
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

type Row = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const nullableStr = (value: unknown): string | null => (typeof value === "string" ? value : null);
const num = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
};

function dbError(label: string, error: { message?: string; code?: string } | null): never {
  // Log the database error code only; messages can echo row values.
  logError("db", label, { code: error?.code });
  throw new AppError("We couldn't save or load that right now. Please try again.", {
    status: 500,
    code: "database_error",
  });
}

function mapProfile(row: Row): ProfileRow {
  return {
    id: str(row.id),
    name: str(row.name),
    language: str(row.language) as ProfileRow["language"],
    created_at: str(row.created_at),
    updated_at: str(row.updated_at) || str(row.created_at),
  };
}

function mapElder(row: Row): ElderRow {
  return {
    id: str(row.id),
    owner_id: str(row.owner_id),
    name: str(row.name),
    relation: str(row.relation),
    language: str(row.language) as ElderRow["language"],
    last_contact_at: nullableStr(row.last_contact_at),
    created_at: str(row.created_at),
    updated_at: str(row.updated_at) || str(row.created_at),
  };
}

function mapLink(row: Row): ElderLinkRow {
  return {
    id: str(row.id),
    elder_id: str(row.elder_id),
    token_hash: str(row.token_hash),
    expires_at: str(row.expires_at),
    revoked_at: nullableStr(row.revoked_at),
    created_at: str(row.created_at),
  };
}

function mapMessage(row: Row): MessageRow {
  return {
    id: str(row.id),
    elder_id: str(row.elder_id),
    sender: row.sender === "elder" ? "elder" : "member",
    audio_path: nullableStr(row.audio_path),
    transcript: nullableStr(row.transcript),
    translated_text: nullableStr(row.translated_text),
    tts_audio_path: nullableStr(row.tts_audio_path),
    summary: nullableStr(row.summary),
    status:
      row.status === "processing" || row.status === "ready" || row.status === "failed"
        ? row.status
        : "pending",
    error: nullableStr(row.error),
    created_at: str(row.created_at),
    updated_at: str(row.updated_at) || str(row.created_at),
    step_status: normalizeStepStatus(row.step_status ?? defaultStepStatus()),
    prism_score: num(row.prism_score),
    duration_seconds: num(row.duration_seconds),
  };
}

function mapReminder(row: Row): ReminderRow {
  return {
    id: str(row.id),
    elder_id: str(row.elder_id),
    message_id: nullableStr(row.message_id),
    text: str(row.text),
    due_date: nullableStr(row.due_date),
    done: Boolean(row.done),
    created_at: str(row.created_at),
    updated_at: str(row.updated_at) || str(row.created_at),
  };
}

function mapDocument(row: Row): DocumentRow {
  return {
    id: str(row.id),
    elder_id: str(row.elder_id),
    file_path: str(row.file_path),
    extracted_text: nullableStr(row.extracted_text),
    translated_text: nullableStr(row.translated_text),
    audio_path: nullableStr(row.audio_path),
    title: str(row.title) || "Paper",
    audio_duration: num(row.audio_duration),
    created_at: str(row.created_at),
  };
}

function mapVoice(row: Row): VoiceRow {
  return {
    id: str(row.id),
    owner_id: str(row.owner_id),
    sarvam_voice_id: str(row.sarvam_voice_id),
    consent_at: str(row.consent_at),
    audio_path: nullableStr(row.audio_path),
    created_at: str(row.created_at),
  };
}

function mapConsent(row: Row): ConsentRow {
  return {
    id: str(row.id),
    owner_id: str(row.owner_id),
    elder_id: nullableStr(row.elder_id),
    subject: row.subject === "elder" ? "elder" : "member",
    version: str(row.version),
    granted_at: str(row.granted_at),
    revoked_at: nullableStr(row.revoked_at),
  };
}

function messagePatchToRow(patch: MessagePatch): Row {
  const update: Row = {};
  if (patch.audio_path !== undefined) update.audio_path = patch.audio_path;
  if (patch.transcript !== undefined) update.transcript = patch.transcript;
  if (patch.translated_text !== undefined) update.translated_text = patch.translated_text;
  if (patch.tts_audio_path !== undefined) update.tts_audio_path = patch.tts_audio_path;
  if (patch.summary !== undefined) update.summary = patch.summary;
  if (patch.status !== undefined) update.status = patch.status;
  if (patch.error !== undefined) update.error = patch.error;
  if (patch.step_status !== undefined) update.step_status = patch.step_status;
  if (patch.prism_score !== undefined) update.prism_score = patch.prism_score;
  if (patch.duration_seconds !== undefined) update.duration_seconds = patch.duration_seconds;
  update.updated_at = new Date().toISOString();
  return update;
}

export class SupabaseRepo implements DataRepo {
  private readonly db: SupabaseClient;

  constructor(db?: SupabaseClient) {
    this.db = db ?? getAdminSupabase();
  }

  async getProfile(id: string): Promise<ProfileRow | null> {
    const { data, error } = await this.db.from("profiles").select("*").eq("id", id).maybeSingle();
    if (error) dbError("load profile", error);
    return data ? mapProfile(data as Row) : null;
  }

  async getOrCreateProfile(input: NewProfile): Promise<ProfileRow> {
    const existing = await this.getProfile(input.id);
    if (existing) return existing;
    const { error } = await this.db.from("profiles").insert({
      id: input.id,
      name: input.name,
      language: input.language,
    });
    if (error && error.code !== "23505") dbError("create profile", error);
    const created = await this.getProfile(input.id);
    if (!created) dbError("create profile", error);
    return created;
  }

  async updateProfile(id: string, patch: ProfilePatch): Promise<ProfileRow> {
    const update: Row = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) update.name = patch.name;
    if (patch.language !== undefined) update.language = patch.language;
    const { data, error } = await this.db
      .from("profiles")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();
    if (error) dbError("update profile", error);
    return mapProfile(data as Row);
  }

  async deleteProfile(id: string): Promise<void> {
    const { error } = await this.db.from("profiles").delete().eq("id", id);
    if (error) dbError("delete profile", error);
  }

  async listElders(ownerId: string): Promise<ElderRow[]> {
    const { data, error } = await this.db
      .from("elders")
      .select("*")
      .eq("owner_id", ownerId)
      .order("last_contact_at", { ascending: false, nullsFirst: false });
    if (error) dbError("load elders", error);
    return (data ?? []).map((row) => mapElder(row as Row));
  }

  async getElder(id: string): Promise<ElderRow | null> {
    const { data, error } = await this.db.from("elders").select("*").eq("id", id).maybeSingle();
    if (error) dbError("load elder", error);
    return data ? mapElder(data as Row) : null;
  }

  async createElder(input: NewElder): Promise<ElderRow> {
    const { data, error } = await this.db
      .from("elders")
      .insert({
        owner_id: input.owner_id,
        name: input.name,
        relation: input.relation,
        language: input.language,
        last_contact_at: input.last_contact_at ?? null,
      })
      .select("*")
      .single();
    if (error) dbError("create elder", error);
    return mapElder(data as Row);
  }

  async updateElderLastContact(id: string, at: string): Promise<void> {
    const { error } = await this.db
      .from("elders")
      .update({ last_contact_at: at, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) dbError("update last contact", error);
  }

  async createElderLink(input: NewElderLink): Promise<ElderLinkRow> {
    const { data, error } = await this.db
      .from("elder_links")
      .insert({
        elder_id: input.elder_id,
        token_hash: input.token_hash,
        expires_at: input.expires_at,
      })
      .select("*")
      .single();
    if (error) dbError("create elder link", error);
    return mapLink(data as Row);
  }

  async findActiveLinkByTokenHash(tokenHash: string, now: string): Promise<ElderLinkRow | null> {
    const { data, error } = await this.db
      .from("elder_links")
      .select("*")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .gt("expires_at", now)
      .maybeSingle();
    if (error) dbError("find elder link", error);
    return data ? mapLink(data as Row) : null;
  }

  async listMessages(elderId: string): Promise<MessageRow[]> {
    const { data, error } = await this.db
      .from("messages")
      .select("*")
      .eq("elder_id", elderId)
      .order("created_at", { ascending: true });
    if (error) dbError("load messages", error);
    return (data ?? []).map((row) => mapMessage(row as Row));
  }

  async getMessage(id: string): Promise<MessageRow | null> {
    const { data, error } = await this.db.from("messages").select("*").eq("id", id).maybeSingle();
    if (error) dbError("load message", error);
    return data ? mapMessage(data as Row) : null;
  }

  async createMessage(input: NewMessage): Promise<MessageRow> {
    const { data, error } = await this.db
      .from("messages")
      .insert({
        elder_id: input.elder_id,
        sender: input.sender,
        audio_path: input.audio_path ?? null,
        transcript: input.transcript ?? null,
        translated_text: input.translated_text ?? null,
        tts_audio_path: input.tts_audio_path ?? null,
        summary: input.summary ?? null,
        status: input.status ?? "pending",
        error: input.error ?? null,
        step_status: normalizeStepStatus(input.step_status ?? defaultStepStatus()),
        prism_score: input.prism_score ?? null,
        duration_seconds: input.duration_seconds ?? null,
      })
      .select("*")
      .single();
    if (error) dbError("create message", error);
    return mapMessage(data as Row);
  }

  async updateMessage(id: string, patch: MessagePatch): Promise<MessageRow> {
    const { data, error } = await this.db
      .from("messages")
      .update(messagePatchToRow(patch))
      .eq("id", id)
      .select("*")
      .single();
    if (error) dbError("update message", error);
    return mapMessage(data as Row);
  }

  async listReminders(elderId: string): Promise<ReminderRow[]> {
    const { data, error } = await this.db
      .from("reminders")
      .select("*")
      .eq("elder_id", elderId)
      .order("created_at", { ascending: true });
    if (error) dbError("load reminders", error);
    return (data ?? []).map((row) => mapReminder(row as Row));
  }

  async getReminder(id: string): Promise<ReminderRow | null> {
    const { data, error } = await this.db.from("reminders").select("*").eq("id", id).maybeSingle();
    if (error) dbError("load reminder", error);
    return data ? mapReminder(data as Row) : null;
  }

  async createReminder(input: NewReminder): Promise<ReminderRow> {
    const { data, error } = await this.db
      .from("reminders")
      .insert({
        elder_id: input.elder_id,
        message_id: input.message_id ?? null,
        text: input.text,
        due_date: input.due_date ?? null,
        done: input.done ?? false,
      })
      .select("*")
      .single();
    if (error) dbError("create reminder", error);
    return mapReminder(data as Row);
  }

  async updateReminder(id: string, patch: ReminderPatch): Promise<ReminderRow> {
    const update: Row = { updated_at: new Date().toISOString() };
    if (patch.text !== undefined) update.text = patch.text;
    if (patch.due_date !== undefined) update.due_date = patch.due_date;
    if (patch.done !== undefined) update.done = patch.done;
    const { data, error } = await this.db
      .from("reminders")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();
    if (error) dbError("update reminder", error);
    return mapReminder(data as Row);
  }

  async listDocuments(elderId: string): Promise<DocumentRow[]> {
    const { data, error } = await this.db
      .from("documents")
      .select("*")
      .eq("elder_id", elderId)
      .order("created_at", { ascending: false });
    if (error) dbError("load documents", error);
    return (data ?? []).map((row) => mapDocument(row as Row));
  }

  async getDocument(id: string): Promise<DocumentRow | null> {
    const { data, error } = await this.db.from("documents").select("*").eq("id", id).maybeSingle();
    if (error) dbError("load document", error);
    return data ? mapDocument(data as Row) : null;
  }

  async createDocument(input: NewDocument): Promise<DocumentRow> {
    const { data, error } = await this.db
      .from("documents")
      .insert({
        elder_id: input.elder_id,
        file_path: input.file_path,
        extracted_text: input.extracted_text ?? null,
        translated_text: input.translated_text ?? null,
        audio_path: input.audio_path ?? null,
        title: input.title ?? "Paper",
        audio_duration: input.audio_duration ?? null,
      })
      .select("*")
      .single();
    if (error) dbError("create document", error);
    return mapDocument(data as Row);
  }

  async getVoiceByOwner(ownerId: string): Promise<VoiceRow | null> {
    const { data, error } = await this.db
      .from("voices")
      .select("*")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (error) dbError("load voice", error);
    return data ? mapVoice(data as Row) : null;
  }

  async createVoice(input: NewVoice): Promise<VoiceRow> {
    const { data, error } = await this.db
      .from("voices")
      .upsert(
        {
          owner_id: input.owner_id,
          sarvam_voice_id: input.sarvam_voice_id,
          consent_at: input.consent_at,
          audio_path: input.audio_path ?? null,
        },
        { onConflict: "owner_id" },
      )
      .select("*")
      .single();
    if (error) dbError("create voice", error);
    return mapVoice(data as Row);
  }

  async deleteVoiceByOwner(ownerId: string): Promise<void> {
    const { error } = await this.db.from("voices").delete().eq("owner_id", ownerId);
    if (error) dbError("delete voice", error);
  }

  async listStoragePathsForOwner(ownerId: string): Promise<string[]> {
    const { data: elderRows, error: elderError } = await this.db
      .from("elders")
      .select("id")
      .eq("owner_id", ownerId);
    if (elderError) dbError("list elder ids", elderError);
    const elderIds = (elderRows ?? []).map((row) => str((row as Row).id)).filter(Boolean);
    const paths: string[] = [];

    if (elderIds.length > 0) {
      const { data: messages, error: messageError } = await this.db
        .from("messages")
        .select("audio_path, tts_audio_path")
        .in("elder_id", elderIds);
      if (messageError) dbError("list message paths", messageError);
      for (const row of messages ?? []) {
        const record = row as Row;
        if (nullableStr(record.audio_path)) paths.push(str(record.audio_path));
        if (nullableStr(record.tts_audio_path)) paths.push(str(record.tts_audio_path));
      }

      const { data: documents, error: documentError } = await this.db
        .from("documents")
        .select("file_path, audio_path")
        .in("elder_id", elderIds);
      if (documentError) dbError("list document paths", documentError);
      for (const row of documents ?? []) {
        const record = row as Row;
        if (nullableStr(record.file_path)) paths.push(str(record.file_path));
        if (nullableStr(record.audio_path)) paths.push(str(record.audio_path));
      }
    }

    const { data: voice, error: voiceError } = await this.db
      .from("voices")
      .select("audio_path")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (voiceError) dbError("list voice path", voiceError);
    if (voice && nullableStr((voice as Row).audio_path)) paths.push(str((voice as Row).audio_path));

    return Array.from(new Set(paths));
  }
  async revokeElderLinks(elderId: string, at: string): Promise<number> {
    const { data, error } = await this.db
      .from("elder_links")
      .update({ revoked_at: at })
      .eq("elder_id", elderId)
      .is("revoked_at", null)
      .select("id");
    if (error) dbError("revoke elder links", error);
    return (data ?? []).length;
  }

  async getConsent(
    ownerId: string,
    elderId: string | null,
    subject: "member" | "elder",
  ): Promise<ConsentRow | null> {
    let query = this.db
      .from("consents")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("subject", subject)
      .is("revoked_at", null);
    query = subject === "elder" ? query.eq("elder_id", elderId ?? "") : query.is("elder_id", null);
    const { data, error } = await query
      .order("granted_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) dbError("load consent", error);
    return data ? mapConsent(data as Row) : null;
  }

  async grantConsent(input: NewConsent): Promise<ConsentRow> {
    const now = new Date().toISOString();
    const elderId = input.subject === "elder" ? input.elder_id ?? null : null;
    let revokeQuery = this.db
      .from("consents")
      .update({ revoked_at: now })
      .eq("owner_id", input.owner_id)
      .eq("subject", input.subject)
      .is("revoked_at", null);
    revokeQuery = input.subject === "elder" ? revokeQuery.eq("elder_id", elderId ?? "") : revokeQuery.is("elder_id", null);
    const { error: revokeError } = await revokeQuery;
    if (revokeError) dbError("revoke previous consent", revokeError);

    const { data, error } = await this.db
      .from("consents")
      .insert({
        owner_id: input.owner_id,
        elder_id: elderId,
        subject: input.subject,
        version: input.version,
        granted_at: now,
      })
      .select("*")
      .single();
    if (error) dbError("grant consent", error);
    return mapConsent(data as Row);
  }

  async consumeRateLimit(input: {
    bucket: string;
    limit: number;
    windowSeconds: number;
  }): Promise<RateLimitResult> {
    const { data, error } = await this.db.rpc("consume_rate_limit", {
      p_bucket: input.bucket,
      p_limit: input.limit,
      p_window_seconds: input.windowSeconds,
    });
    if (error) dbError("consume rate limit", error);
    const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
    if (!row) dbError("consume rate limit", null);
    return {
      allowed: Boolean(row.allowed),
      remaining: num(row.remaining) ?? 0,
      resetAt: str(row.reset_at) || new Date().toISOString(),
      limit: input.limit,
      bucket: input.bucket,
    };
  }

}
