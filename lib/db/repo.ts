import type { LanguageCode } from "@/lib/languages";
import type {
  ConsentRow,
  DocumentRow,
  ElderLinkRow,
  ElderRow,
  MessagePatch,
  MessageRow,
  NewConsent,
  NewDocument,
  NewElder,
  NewElderLink,
  NewMessage,
  NewProfile,
  NewReminder,
  NewVoice,
  ProfilePatch,
  ProfileRow,
  RateLimitResult,
  ReminderPatch,
  ReminderRow,
  VoiceRow,
} from "./types";

/**
 * The storage contract used by routes and the processing pipeline.
 * SupabaseRepo is the production implementation; MemoryRepo is for tests.
 */
export interface DataRepo {
  getProfile(id: string): Promise<ProfileRow | null>;
  getOrCreateProfile(input: NewProfile): Promise<ProfileRow>;
  updateProfile(id: string, patch: ProfilePatch): Promise<ProfileRow>;
  deleteProfile(id: string): Promise<void>;

  listElders(ownerId: string): Promise<ElderRow[]>;
  getElder(id: string): Promise<ElderRow | null>;
  createElder(input: NewElder): Promise<ElderRow>;
  updateElderLastContact(id: string, at: string): Promise<void>;

  createElderLink(input: NewElderLink): Promise<ElderLinkRow>;
  findActiveLinkByTokenHash(tokenHash: string, now: string): Promise<ElderLinkRow | null>;
  revokeElderLinks(elderId: string, at: string): Promise<number>;

  listMessages(elderId: string): Promise<MessageRow[]>;
  getMessage(id: string): Promise<MessageRow | null>;
  createMessage(input: NewMessage): Promise<MessageRow>;
  updateMessage(id: string, patch: MessagePatch): Promise<MessageRow>;

  listReminders(elderId: string): Promise<ReminderRow[]>;
  getReminder(id: string): Promise<ReminderRow | null>;
  createReminder(input: NewReminder): Promise<ReminderRow>;
  updateReminder(id: string, patch: ReminderPatch): Promise<ReminderRow>;

  listDocuments(elderId: string): Promise<DocumentRow[]>;
  getDocument(id: string): Promise<DocumentRow | null>;
  createDocument(input: NewDocument): Promise<DocumentRow>;

  getVoiceByOwner(ownerId: string): Promise<VoiceRow | null>;
  createVoice(input: NewVoice): Promise<VoiceRow>;
  deleteVoiceByOwner(ownerId: string): Promise<void>;

  listStoragePathsForOwner(ownerId: string): Promise<string[]>;

  getConsent(ownerId: string, elderId: string | null, subject: "member" | "elder"): Promise<ConsentRow | null>;
  grantConsent(input: NewConsent): Promise<ConsentRow>;
  consumeRateLimit(input: { bucket: string; limit: number; windowSeconds: number }): Promise<RateLimitResult>;
}

export type { LanguageCode };
