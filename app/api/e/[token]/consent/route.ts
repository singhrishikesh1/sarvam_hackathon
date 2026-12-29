import { NextResponse } from "next/server";

import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, tokenBucket } from "@/lib/rate-limit";
import { resolveElderByToken } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { consentSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const repo = getRepo();
    const elder = await resolveElderByToken(repo, token);
    await enforceRateLimits([
      { repo, bucket: tokenBucket(token, "consent"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "consent"), limit: 20, windowSeconds: 3600 },
    ]);
    const input = await readJson(request, consentSchema);
    await repo.grantConsent({
      owner_id: elder.owner_id,
      elder_id: elder.id,
      subject: "elder",
      version: input.version,
    });
    return NextResponse.json({ consentGranted: true, version: input.version });
  } catch (error) {
    return errorResponse(error);
  }
}
