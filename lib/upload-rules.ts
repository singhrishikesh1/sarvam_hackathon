import { AppError } from "@/lib/server/api";

export type UploadKind = "message" | "reply" | "voice" | "document" | "dictate";

const AUDIO_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/flac",
];

const DOCUMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const RULES: Record<UploadKind, { types: string[]; maxBytes: number; label: string }> = {
  message: { types: AUDIO_TYPES, maxBytes: 15 * 1024 * 1024, label: "voice note" },
  reply: { types: AUDIO_TYPES, maxBytes: 15 * 1024 * 1024, label: "reply" },
  dictate: { types: AUDIO_TYPES, maxBytes: 15 * 1024 * 1024, label: "dictation" },
  voice: { types: AUDIO_TYPES, maxBytes: 20 * 1024 * 1024, label: "voice sample" },
  document: { types: DOCUMENT_TYPES, maxBytes: 15 * 1024 * 1024, label: "paper" },
};

export function extensionForContentType(contentType: string): string {
  const map: Record<string, string> = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/aac": "aac",
    "audio/flac": "flac",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };
  return map[contentType] ?? "bin";
}

export function assertUploadAllowed(kind: UploadKind, contentType: string, size: number): void {
  const rule = RULES[kind];
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!rule.types.includes(normalized)) {
    throw new AppError(
      kind === "document"
        ? "Upload a JPG, PNG, WebP photo or a PDF."
        : "That audio format isn't supported. Record inside the app or upload WebM, M4A, MP3, WAV or OGG.",
      { status: 415, code: "unsupported_file_type" },
    );
  }
  if (size > rule.maxBytes) {
    throw new AppError(`That ${rule.label} is too large.`, { status: 413, code: "file_too_large" });
  }
}

export function uploadPrefix(kind: UploadKind, ownerOrElderId: string): string {
  switch (kind) {
    case "message":
      return `messages/${ownerOrElderId}`;
    case "reply":
      return `replies/${ownerOrElderId}`;
    case "voice":
      return `voices/${ownerOrElderId}`;
    case "document":
      return `documents/${ownerOrElderId}`;
    case "dictate":
      return `dictate/${ownerOrElderId}`;
  }
}

export function assertPathPrefix(path: string, prefix: string): void {
  if (!path.startsWith(`${prefix}/`)) {
    throw new AppError("That uploaded file doesn't belong to this request.", {
      status: 422,
      code: "invalid_upload_path",
    });
  }
}

/** Re-check the real stored bytes, not only the size/type declared at upload time. */
export function assertStoredFileAllowed(kind: UploadKind, contentType: string, size: number): void {
  if (!Number.isFinite(size) || size <= 0) {
    throw new AppError("That file is empty. Please upload it again.", {
      status: 422,
      code: "empty_file",
    });
  }
  assertUploadAllowed(kind, contentType, size);
}

/** Objects that were uploaded to a folder but never attached to a record. */
export function orphanUploads(uploaded: string[], referenced: string[]): string[] {
  const keep = new Set(referenced);
  return uploaded.filter((path) => !keep.has(path));
}

/** Folder prefixes that hold one owner's uploads (per member and per parent). */
export function ownerUploadPrefixes(ownerId: string, elderIds: string[]): string[] {
  return [
    `messages/${ownerId}`,
    `voices/${ownerId}`,
    `dictate/${ownerId}`,
    ...elderIds.flatMap((elderId) => [`replies/${elderId}`, `documents/${elderId}`]),
  ];
}
