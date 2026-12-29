import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, tokenBucket, userBucket, type RateLimitInput } from "@/lib/rate-limit";
import { requireElderConsent, requireOwnedElder, resolveElderByToken } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { getStorage } from "@/lib/storage";
import { assertUploadAllowed, extensionForContentType, uploadPrefix } from "@/lib/upload-rules";
import { uploadSignSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns a short-lived signed upload URL. The browser uploads the file
 * straight to Supabase Storage; the file never passes through this function.
 */
export async function POST(request: Request) {
  try {
    const input = await readJson(request, uploadSignSchema);
    const repo = getRepo();
    let ownerOrElderId: string;
    const limits: RateLimitInput[] = [];

    if (input.kind === "message") {
      const { profile } = await requireProfile();
      await requireOwnedElder(repo, profile.id, input.elderId ?? "");
      ownerOrElderId = profile.id;
      limits.push(
        { repo, bucket: userBucket(profile.id, "upload"), limit: 60, windowSeconds: 600 },
        { repo, bucket: ipBucket(request, "upload"), limit: 120, windowSeconds: 600 },
      );
    } else if (input.kind === "reply") {
      const token = input.token ?? "";
      const elder = await resolveElderByToken(repo, token);
      await requireElderConsent(repo, elder);
      ownerOrElderId = elder.id;
      limits.push(
        { repo, bucket: tokenBucket(token, "upload"), limit: 30, windowSeconds: 600 },
        { repo, bucket: ipBucket(request, "upload"), limit: 60, windowSeconds: 600 },
      );
    } else if (input.kind === "document") {
      if (input.token) {
        const token = input.token;
        const elder = await resolveElderByToken(repo, token);
        await requireElderConsent(repo, elder);
        ownerOrElderId = elder.id;
        limits.push(
          { repo, bucket: tokenBucket(token, "upload"), limit: 20, windowSeconds: 600 },
          { repo, bucket: ipBucket(request, "upload"), limit: 40, windowSeconds: 600 },
        );
      } else {
        const { profile } = await requireProfile();
        const elder = await requireOwnedElder(repo, profile.id, input.elderId ?? "");
        ownerOrElderId = elder.id;
        limits.push(
          { repo, bucket: userBucket(profile.id, "upload"), limit: 60, windowSeconds: 600 },
          { repo, bucket: ipBucket(request, "upload"), limit: 120, windowSeconds: 600 },
        );
      }
    } else {
      const { profile } = await requireProfile();
      ownerOrElderId = profile.id;
      limits.push(
        { repo, bucket: userBucket(profile.id, "upload"), limit: 60, windowSeconds: 600 },
        { repo, bucket: ipBucket(request, "upload"), limit: 120, windowSeconds: 600 },
      );
    }

    await enforceRateLimits(limits);

    const contentType = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
    assertUploadAllowed(input.kind, contentType, input.size);

    const extension = extensionForContentType(contentType);
    const path = `${uploadPrefix(input.kind, ownerOrElderId)}/${randomUUID()}.${extension}`;
    const storage = getStorage();
    const signed = await storage.createSignedUploadUrl(path);

    return NextResponse.json({
      bucket: storage.bucket,
      path: signed.path,
      token: signed.token,
      signedUrl: signed.signedUrl,
      expiresInSeconds: 120,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
