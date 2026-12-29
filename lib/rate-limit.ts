import { createHmac } from "node:crypto";

import { getRepo } from "@/lib/db";
import type { DataRepo } from "@/lib/db/repo";
import type { RateLimitResult } from "@/lib/db/types";
import { AppError } from "@/lib/server/api";
import { getTokenPepper } from "@/lib/server/env";
import { hashElderToken } from "@/lib/server/security";

/** Hash a token or IP so raw values never reach the rate_limits table. */
export function opaqueRateKey(value: string): string {
  return createHmac("sha256", getTokenPepper()).update(value).digest("hex").slice(0, 32);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export function userBucket(userId: string, action: string): string {
  return `user:${userId}:${action}`;
}

export function tokenBucket(token: string, action: string): string {
  return `token:${hashElderToken(token).slice(0, 32)}:${action}`;
}

export function ipBucket(request: Request, action: string): string {
  return `ip:${opaqueRateKey(clientIp(request))}:${action}`;
}

export interface RateLimitInput {
  repo?: DataRepo;
  bucket: string;
  limit: number;
  windowSeconds: number;
}

export async function enforceRateLimit(input: RateLimitInput): Promise<RateLimitResult> {
  const repo = input.repo ?? getRepo();
  const result = await repo.consumeRateLimit({
    bucket: input.bucket,
    limit: input.limit,
    windowSeconds: input.windowSeconds,
  });
  if (!result.allowed) {
    const waitSeconds = Math.max(
      1,
      Math.ceil((new Date(result.resetAt).getTime() - Date.now()) / 1000),
    );
    throw new AppError("Too many requests. Please wait a moment and try again.", {
      status: 429,
      code: "rate_limited",
      headers: { "Retry-After": String(waitSeconds) },
    });
  }
  return result;
}

/** Apply several buckets in order. The first exhausted bucket stops the request. */
export async function enforceRateLimits(inputs: RateLimitInput[]): Promise<void> {
  for (const input of inputs) await enforceRateLimit(input);
}
