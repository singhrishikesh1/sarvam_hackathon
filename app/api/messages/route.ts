import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toMessageDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { requireOwnedElder } from "@/lib/server/access";
import { errorResponse, readJson, AppError } from "@/lib/server/api";
import { assertPathPrefix } from "@/lib/upload-rules";
import { createMessageSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "message"), limit: 20, windowSeconds: 300 },
      { repo, bucket: ipBucket(request, "message"), limit: 40, windowSeconds: 300 },
    ]);
    const input = await readJson(request, createMessageSchema);
    const elder = await requireOwnedElder(repo, profile.id, input.elderId);

    if (input.kind === "voice") {
      assertPathPrefix(input.audioPath ?? "", `messages/${profile.id}`);
    }

    const message = await repo.createMessage({
      elder_id: elder.id,
      sender: "member",
      audio_path: input.kind === "voice" ? input.audioPath ?? null : null,
      transcript: input.kind === "text" ? input.text ?? null : null,
      duration_seconds: input.kind === "voice" ? input.audioDuration ?? null : null,
      status: "pending",
    });
    return NextResponse.json({ message: await toMessageDto(message) }, { status: 201 });
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    return errorResponse(error);
  }
}
