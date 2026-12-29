import { z } from "zod";

import { CONSENT_VERSION } from "@/lib/consent";
import { LANGUAGE_CODES } from "@/lib/languages";

export const languageSchema = z.enum(LANGUAGE_CODES);
const uuid = z.string().uuid("That id is not valid.");

export const safeStoragePathSchema = z
  .string()
  .trim()
  .min(1, "A file path is required.")
  .max(400)
  .refine(
    (value) => !value.includes("..") && !value.includes("\\") && !value.includes("\0") && !value.startsWith("/"),
    "That file path is not allowed.",
  );

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
});

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1, "Add your name.").max(80).optional(),
    languageCode: languageSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.languageCode !== undefined, {
    message: "Nothing to update.",
  });

export const createElderSchema = z.object({
  name: z.string().trim().min(1, "Add your parent's name.").max(80, "Keep the name under 80 characters."),
  relationship: z
    .string()
    .trim()
    .min(1, "Add what you call them, for example Maa or Papa.")
    .max(40, "Keep this under 40 characters."),
  languageCode: languageSchema,
});

export const createMessageSchema = z
  .object({
    elderId: uuid,
    kind: z.enum(["voice", "text"]),
    text: z.string().trim().max(1000, "Keep a written note under 1,000 characters.").optional(),
    audioPath: safeStoragePathSchema.optional(),
    audioDuration: z.number().min(0.2).max(120).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "voice") {
      if (!value.audioPath) {
        ctx.addIssue({ code: "custom", path: ["audioPath"], message: "Upload a voice note first." });
      }
      if (value.audioDuration === undefined) {
        ctx.addIssue({ code: "custom", path: ["audioDuration"], message: "The recording length is missing." });
      }
    }
    if (value.kind === "text" && (!value.text || value.text.length === 0)) {
      ctx.addIssue({ code: "custom", path: ["text"], message: "Write a note first." });
    }
  });

export const replySchema = z.object({
  audioPath: safeStoragePathSchema,
  audioDuration: z.number().min(0.2).max(120),
});

export const uploadSignSchema = z
  .object({
    kind: z.enum(["message", "reply", "voice", "document", "dictate"]),
    contentType: z.string().trim().min(3).max(100),
    size: z.number().int().positive().max(52_428_800),
    elderId: uuid.optional(),
    token: z.string().trim().min(20).max(200).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === "message" && !value.elderId) {
      ctx.addIssue({ code: "custom", path: ["elderId"], message: "Choose which parent this note is for." });
    }
    if ((value.kind === "reply" || value.kind === "document") && !value.token && !value.elderId) {
      ctx.addIssue({ code: "custom", path: ["token"], message: "Add the elder link token or an elderId." });
    }
  });

export const documentCreateSchema = z
  .object({
    elderId: uuid.optional(),
    token: z.string().trim().min(20).max(200).optional(),
    filePath: safeStoragePathSchema,
    title: z.string().trim().min(1).max(120).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.elderId && !value.token) {
      ctx.addIssue({ code: "custom", path: ["elderId"], message: "Choose which parent this paper belongs to." });
    }
  });

export const voiceCreateSchema = z.object({
  audioPath: safeStoragePathSchema,
  durationSeconds: z.number().min(5, "Record at least 5 seconds; 10 to 15 seconds is best.").max(15.5, "Keep the voice sample to 15 seconds or less."),
  consentAccepted: z.literal(true, { message: "Tick the consent box before creating your voice." }),
});

export const dictateSchema = z.object({
  audioPath: safeStoragePathSchema,
  audioDuration: z.number().min(0.2).max(30.5).optional(),
});

export const elderActionSchema = z.object({ elderId: uuid });

export const reminderPatchSchema = z.object({ done: z.boolean() });

export const consentSchema = z.object({
  version: z.literal(CONSENT_VERSION, { message: "Reload the page and read the current consent." }),
  accepted: z.literal(true, { message: "Tick the consent box before continuing." }),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type CreateElderInput = z.infer<typeof createElderSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
export type ReplyInput = z.infer<typeof replySchema>;
export type UploadSignInput = z.infer<typeof uploadSignSchema>;
export type DocumentCreateInput = z.infer<typeof documentCreateSchema>;
export type VoiceCreateInput = z.infer<typeof voiceCreateSchema>;
export type DictateInput = z.infer<typeof dictateSchema>;
