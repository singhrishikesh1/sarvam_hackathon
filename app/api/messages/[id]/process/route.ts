import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toMessageDto } from "@/lib/dto";
import { processMessage } from "@/lib/pipeline";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { requireOwnedMessage } from "@/lib/server/access";
import { errorResponse } from "@/lib/server/api";
import { getSarvamClients } from "@/lib/sarvam";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { profile } = await requireProfile();
    const repo = getRepo();
    await requireOwnedMessage(repo, profile.id, id);
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "process"), limit: 30, windowSeconds: 300 },
      { repo, bucket: ipBucket(request, "process"), limit: 60, windowSeconds: 300 },
    ]);

    const processed = await processMessage(id, {
      repo,
      storage: getStorage(),
      sarvam: getSarvamClients(),
    });
    return NextResponse.json({ message: await toMessageDto(processed) });
  } catch (error) {
    return errorResponse(error);
  }
}
