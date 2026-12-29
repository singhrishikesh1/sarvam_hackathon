import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, readJson, AppError } from "@/lib/server/api";
import { getSarvamClients } from "@/lib/sarvam";
import { getStorage } from "@/lib/storage";
import { assertPathPrefix, assertStoredFileAllowed } from "@/lib/upload-rules";
import { dictateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "dictate"), limit: 20, windowSeconds: 600 },
      { repo, bucket: ipBucket(request, "dictate"), limit: 40, windowSeconds: 600 },
    ]);
    const input = await readJson(request, dictateSchema);
    assertPathPrefix(input.audioPath, `dictate/${profile.id}`);

    const file = await getStorage().download(input.audioPath);
    assertStoredFileAllowed("dictate", file.contentType, file.bytes.length);
    const filename = input.audioPath.split("/").pop() || "dictation.webm";
    const result = await getSarvamClients().dictate.transcribe({
      bytes: file.bytes,
      filename,
      contentType: file.contentType,
      languageCode: profile.language,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return errorResponse(error);
  }
}
