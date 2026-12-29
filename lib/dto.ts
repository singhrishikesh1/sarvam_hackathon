import type {
  DocumentRow,
  ElderRow,
  MessageRow,
  ProfileRow,
  ReminderRow,
  VoiceRow,
} from "@/lib/db/types";
import { lampState } from "@/lib/lamp";
import { estimateSpeechSeconds } from "@/lib/sarvam/text";
import { getStorage } from "@/lib/storage";
import { truncate } from "@/lib/utils";

export interface ProfileDto {
  id: string;
  name: string;
  email: string;
  languageCode: ProfileRow["language"];
}

export interface ElderDto {
  id: string;
  name: string;
  relationship: string;
  languageCode: ElderRow["language"];
  token: string;
  lastExchangeAt: string | null;
  createdAt: string;
}

export interface ElderSummaryDto extends ElderDto {
  lamp: ReturnType<typeof lampState>;
  lastMessagePreview: string | null;
  openReminderCount: number;
  /** Sarvam Prism call-today probability from the latest message, 0..1. */
  callToday: number | null;
}

export interface MessageDto {
  id: string;
  elderId: string;
  sender: "member" | "elder";
  kind: "voice" | "text" | "reply";
  text: string;
  otherText?: string;
  createdAt: string;
  audioDuration?: number;
  audioUrl?: string;
  summary?: string;
  /** Sarvam Prism call-today probability, 0..1 (null when the step hasn't run). */
  callToday?: number;
}

export interface ReminderDto {
  id: string;
  elderId: string;
  text: string;
  dueDate: string | null;
  done: boolean;
}

export interface DocumentDto {
  id: string;
  elderId: string;
  title: string;
  translatedText: string;
  originalText: string;
  audioDuration: number;
  audioUrl?: string;
  createdAt: string;
}

export interface ElderDetailDto {
  elder: ElderDto;
  lamp: ReturnType<typeof lampState>;
  messages: MessageDto[];
  reminders: ReminderDto[];
  documents: DocumentDto[];
}

export interface PublicMessageDto {
  id: string;
  text: string;
  audioDuration?: number;
  audioUrl?: string;
  createdAt: string;
}

export interface ElderPublicViewDto {
  elder: { name: string; relationship: string; languageCode: ElderRow["language"] };
  member: { name: string };
  consentGranted: boolean;
  messages: PublicMessageDto[];
  documents: Pick<DocumentDto, "id" | "title" | "translatedText" | "audioDuration" | "audioUrl" | "createdAt">[];
}

export interface VoiceDto {
  status: "none" | "ready";
  createdAt: string | null;
}

export function toProfileDto(profile: ProfileRow, email: string): ProfileDto {
  return {
    id: profile.id,
    name: profile.name,
    email,
    languageCode: profile.language,
  };
}

export function toElderDto(elder: ElderRow, token = ""): ElderDto {
  return {
    id: elder.id,
    name: elder.name,
    relationship: elder.relation,
    languageCode: elder.language,
    token,
    lastExchangeAt: elder.last_contact_at,
    createdAt: elder.created_at,
  };
}

export function toReminderDto(reminder: ReminderRow): ReminderDto {
  return {
    id: reminder.id,
    elderId: reminder.elder_id,
    text: reminder.text,
    dueDate: reminder.due_date,
    done: reminder.done,
  };
}

export async function toMessageDto(message: MessageRow): Promise<MessageDto> {
  const audioUrl = (await getStorage().createSignedDownloadUrl(message.tts_audio_path)) ?? undefined;
  const audioDuration = message.duration_seconds ?? undefined;

  if (message.sender === "member") {
    const failedFallback =
      message.status === "failed" ? message.error ?? "This note couldn't be processed." : "";
    return {
      id: message.id,
      elderId: message.elder_id,
      sender: "member",
      kind: message.audio_path ? "voice" : "text",
      text: message.transcript ?? failedFallback,
      otherText: message.translated_text ?? undefined,
      createdAt: message.created_at,
      audioDuration,
      audioUrl,
      summary: message.summary ?? undefined,
      callToday: message.prism_score ?? undefined,
    };
  }

  const failedFallback =
    message.status === "failed" ? message.error ?? "This reply couldn't be processed." : "";
  return {
    id: message.id,
    elderId: message.elder_id,
    sender: "elder",
    kind: "reply",
    text: message.translated_text ?? message.transcript ?? failedFallback,
    otherText: message.transcript ?? undefined,
    createdAt: message.created_at,
    audioDuration,
    audioUrl,
    summary: message.summary ?? undefined,
    callToday: message.prism_score ?? undefined,
  };
}

export async function toDocumentDto(document: DocumentRow): Promise<DocumentDto> {
  const translatedText = document.translated_text ?? document.extracted_text ?? "";
  const audioUrl = (await getStorage().createSignedDownloadUrl(document.audio_path)) ?? undefined;
  return {
    id: document.id,
    elderId: document.elder_id,
    title: document.title || "Paper",
    translatedText,
    originalText: document.extracted_text ?? "",
    audioDuration: document.audio_duration ?? estimateSpeechSeconds(translatedText),
    audioUrl,
    createdAt: document.created_at,
  };
}

export async function toElderDetailDto(input: {
  elder: ElderRow;
  messages: MessageRow[];
  reminders: ReminderRow[];
  documents: DocumentRow[];
}): Promise<ElderDetailDto> {
  const messages = await Promise.all(input.messages.map(toMessageDto));
  const documents = await Promise.all(input.documents.map(toDocumentDto));
  return {
    elder: toElderDto(input.elder),
    lamp: lampState(input.elder.last_contact_at),
    messages,
    reminders: input.reminders.map(toReminderDto),
    documents,
  };
}

export async function toElderSummaryDto(
  elder: ElderRow,
  latestMessage: MessageRow | null,
  openReminderCount: number,
): Promise<ElderSummaryDto> {
  const latest = latestMessage ? await toMessageDto(latestMessage) : null;
  return {
    ...toElderDto(elder),
    lamp: lampState(elder.last_contact_at),
    lastMessagePreview: latest ? truncate(latest.text, 84) : null,
    openReminderCount,
    callToday: latestMessage?.prism_score ?? null,
  };
}

export async function toElderPublicViewDto(input: {
  elder: ElderRow;
  member: ProfileRow | null;
  messages: MessageRow[];
  documents: DocumentRow[];
  consentGranted: boolean;
}): Promise<ElderPublicViewDto> {
  if (!input.consentGranted) {
    return {
      elder: {
        name: input.elder.name,
        relationship: input.elder.relation,
        languageCode: input.elder.language,
      },
      member: { name: input.member?.name || "Your family" },
      consentGranted: false,
      messages: [],
      documents: [],
    };
  }
  const messages = await Promise.all(
    input.messages
      .filter((message) => message.sender === "member" && message.status === "ready")
      .map(async (message): Promise<PublicMessageDto> => ({
        id: message.id,
        text: message.translated_text ?? message.transcript ?? "",
        audioDuration: message.duration_seconds ?? undefined,
        audioUrl: (await getStorage().createSignedDownloadUrl(message.tts_audio_path)) ?? undefined,
        createdAt: message.created_at,
      })),
  );
  const documents = await Promise.all(
    input.documents.map(async (document) => {
      const dto = await toDocumentDto(document);
      return {
        id: dto.id,
        title: dto.title,
        translatedText: dto.translatedText,
        audioDuration: dto.audioDuration,
        audioUrl: dto.audioUrl,
        createdAt: dto.createdAt,
      };
    }),
  );
  return {
    elder: {
      name: input.elder.name,
      relationship: input.elder.relation,
      languageCode: input.elder.language,
    },
    member: { name: input.member?.name || "Your family" },
    consentGranted: true,
    messages,
    documents,
  };
}

export function toVoiceDto(voice: VoiceRow | null): VoiceDto {
  if (!voice) return { status: "none", createdAt: null };
  return { status: "ready", createdAt: voice.consent_at };
}
