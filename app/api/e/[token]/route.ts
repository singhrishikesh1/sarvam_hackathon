import { NextResponse } from "next/server";

import { getRepo } from "@/lib/db";
import { toElderPublicViewDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, tokenBucket } from "@/lib/rate-limit";
import { resolveElderByToken } from "@/lib/server/access";
import { errorResponse } from "@/lib/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: tokenBucket(token, "view"), limit: 120, windowSeconds: 600 },
      { repo, bucket: ipBucket(request, "view"), limit: 240, windowSeconds: 600 },
    ]);
    const elder = await resolveElderByToken(repo, token);
    const [consent, member, messages, documents] = await Promise.all([
      repo.getConsent(elder.owner_id, elder.id, "elder"),
      repo.getProfile(elder.owner_id),
      repo.listMessages(elder.id),
      repo.listDocuments(elder.id),
    ]);
    const consentGranted = Boolean(consent);
    const view = await toElderPublicViewDto({
      elder,
      member,
      messages: consentGranted ? messages : [],
      documents: consentGranted ? documents : [],
      consentGranted,
    });
    return NextResponse.json(
      { view },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
