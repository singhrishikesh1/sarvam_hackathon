import type { SupabaseClient } from "@supabase/supabase-js";

import { getStorageBucket } from "@/lib/server/env";
import { AppError } from "@/lib/server/api";
import { logError, logWarn } from "@/lib/server/log";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface ObjectStorage {
  readonly bucket: string;
  createSignedUploadUrl(path: string): Promise<{ path: string; token: string; signedUrl: string }>;
  createSignedDownloadUrl(path: string | null | undefined, expiresInSeconds?: number): Promise<string | null>;
  download(path: string): Promise<{ bytes: Buffer; contentType: string }>;
  upload(path: string, bytes: Uint8Array | Buffer, contentType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** Every object directly under a folder, e.g. "messages/<userId>". */
  list(prefix: string): Promise<string[]>;
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

export function contentTypeForPath(objectPath: string): string {
  const extension = objectPath.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPE_BY_EXTENSION[extension] ?? "application/octet-stream";
}

export function assertSafeObjectPath(objectPath: string): string {
  const clean = objectPath.replace(/^\/+/, "");
  if (
    !clean ||
    clean.length > 400 ||
    clean.includes("..") ||
    clean.includes("\\") ||
    clean.includes("\0")
  ) {
    throw new AppError("That file path is not allowed.", { status: 400, code: "invalid_path" });
  }
  return clean;
}

export class SupabaseStorage implements ObjectStorage {
  readonly bucket: string;
  private readonly db: SupabaseClient;

  constructor(db?: SupabaseClient, bucket?: string) {
    this.db = db ?? getAdminSupabase();
    this.bucket = bucket ?? getStorageBucket();
  }

  async createSignedUploadUrl(
    path: string,
  ): Promise<{ path: string; token: string; signedUrl: string }> {
    const clean = assertSafeObjectPath(path);
    const { data, error } = await this.db.storage
      .from(this.bucket)
      .createSignedUploadUrl(clean);
    if (error || !data) {
      logError("storage", "create signed upload failed", { code: error?.name });
      throw new AppError("We couldn't prepare the upload. Please try again.", {
        status: 500,
        code: "storage_error",
      });
    }
    return { path: clean, token: data.token, signedUrl: data.signedUrl };
  }

  async createSignedDownloadUrl(
    path: string | null | undefined,
    expiresInSeconds = 300,
  ): Promise<string | null> {
    if (!path) return null;
    try {
      const clean = assertSafeObjectPath(path);
      const { data, error } = await this.db.storage
        .from(this.bucket)
        .createSignedUrl(clean, expiresInSeconds);
      if (error || !data?.signedUrl) {
        logWarn("storage", "create signed download failed", { code: error?.name });
        return null;
      }
      return data.signedUrl;
    } catch (error) {
      logWarn("storage", "create signed download failed", {
        code: error instanceof Error ? error.name : typeof error,
      });
      return null;
    }
  }

  async download(path: string): Promise<{ bytes: Buffer; contentType: string }> {
    const clean = assertSafeObjectPath(path);
    const { data, error } = await this.db.storage.from(this.bucket).download(clean);
    if (error || !data) {
      logError("storage", "download failed", { path: clean, code: error?.name });
      throw new AppError("We couldn't open that file. Please upload it again.", {
        status: 404,
        code: "file_not_found",
      });
    }
    const declared = data.type?.trim();
    return {
      bytes: Buffer.from(await data.arrayBuffer()),
      contentType:
        declared && declared !== "application/octet-stream" ? declared : contentTypeForPath(clean),
    };
  }

  async upload(path: string, bytes: Uint8Array | Buffer, contentType: string): Promise<void> {
    const clean = assertSafeObjectPath(path);
    const { error } = await this.db.storage
      .from(this.bucket)
      .upload(clean, bytes, { contentType, upsert: true });
    if (error) {
      logError("storage", "upload failed", { path: clean, code: error.name });
      throw new AppError("We couldn't save that file. Please try again.", {
        status: 500,
        code: "storage_error",
      });
    }
  }

  async remove(paths: string[]): Promise<void> {
    const cleanPaths = paths.map(assertSafeObjectPath).filter(Boolean);
    if (cleanPaths.length === 0) return;
    const { error } = await this.db.storage.from(this.bucket).remove(cleanPaths);
    if (error) {
      logError("storage", "remove failed", { count: cleanPaths.length, code: error.name });
      throw new AppError("We couldn't delete those files. Please try again.", {
        status: 500,
        code: "storage_error",
      });
    }
  }

  async list(prefix: string): Promise<string[]> {
    const clean = assertSafeObjectPath(prefix);
    const { data, error } = await this.db.storage
      .from(this.bucket)
      .list(clean, { limit: 1000 });
    if (error) {
      logWarn("storage", "list failed", { code: error.name });
      return [];
    }
    return (data ?? [])
      .filter((item) => item.id && item.name.includes("."))
      .map((item) => `${clean}/${item.name}`);
  }
}

/** In-memory object storage for pipeline tests. No local disk. */
export class MemoryStorage implements ObjectStorage {
  readonly bucket = "aangan-test";
  private readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();

  async createSignedUploadUrl(path: string) {
    const clean = assertSafeObjectPath(path);
    return { path: clean, token: "memory-upload-token", signedUrl: `memory://upload/${clean}` };
  }

  async createSignedDownloadUrl(path: string | null | undefined): Promise<string | null> {
    return path ? `memory://download/${path}` : null;
  }

  async download(path: string): Promise<{ bytes: Buffer; contentType: string }> {
    const object = this.objects.get(path);
    if (!object) {
      throw new AppError("We couldn't open that file. Please upload it again.", {
        status: 404,
        code: "file_not_found",
      });
    }
    return { bytes: object.bytes, contentType: object.contentType };
  }

  async upload(path: string, bytes: Uint8Array | Buffer, contentType: string): Promise<void> {
    this.objects.set(path, { bytes: Buffer.from(bytes), contentType });
  }

  async remove(paths: string[]): Promise<void> {
    for (const path of paths) this.objects.delete(path);
  }

  async list(prefix: string): Promise<string[]> {
    const clean = assertSafeObjectPath(prefix);
    return [...this.objects.keys()].filter((key) => key.startsWith(`${clean}/`)).sort();
  }

  has(path: string): boolean {
    return this.objects.has(path);
  }
}

let storage: ObjectStorage | null = null;

export function getStorage(): ObjectStorage {
  if (!storage) storage = new SupabaseStorage();
  return storage;
}
