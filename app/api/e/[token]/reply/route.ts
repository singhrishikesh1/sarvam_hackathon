import { NextResponse } from "next/server";

import { getRepo } from "@/lib/db";
import { toMessageDto } from "@/lib/dto";
import { processMessage } from "@/lib/pipeline";
import { enforceRateLimits, ipBucket, tokenBucket } from "@/lib/rate-limit";
import { requireElderConsent, resolveElderByToken } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { getSarvamClients } from "@/lib/sarvam";
import { getStorage } from "@/lib/storage";
import { assertPathPrefix } from "@/lib/upload-rules";
import { replySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const repo = getRepo();
    const elder = await resolveElderByToken(repo, token);
    await requireElderConsent(repo, elder);
    await enforceRateLimits([
      { repo, bucket: tokenBucket(token, "reply"), limit: 20, windowSeconds: 600 },
      { repo, bucket: ipBucket(request, "reply"), limit: 60, windowSeconds: 600 },
    ]);
    const input = await readJson(request, replySchema);
    assertPathPrefix(input.audioPath, `replies/${elder.id}`);

    const created = await repo.createMessage({
      elder_id: elder.id,
      sender: "elder",
      audio_path: input.audioPath,
      duration_seconds: input.audioDuration,
      status: "pending",
    });

    const processed = await processMessage(created.id, {
      repo,
      storage: getStorage(),
      sarvam: getSarvamClients(),
    });
    return NextResponse.json({ message: await toMessageDto(processed) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
