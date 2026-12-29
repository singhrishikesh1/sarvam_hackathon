import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { CONSENT_VERSION } from "@/lib/consent";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, readJson } from "@/lib/server/api";
import { consentSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function consentDto(granted: boolean, version: string | null, grantedAt: string | null) {
  return { granted, version, grantedAt, currentVersion: CONSENT_VERSION };
}

export async function GET() {
  try {
    const { profile } = await requireProfile();
    const consent = await getRepo().getConsent(profile.id, null, "member");
    return NextResponse.json({
      consent: consentDto(Boolean(consent), consent?.version ?? null, consent?.granted_at ?? null),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "consent"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "consent"), limit: 20, windowSeconds: 3600 },
    ]);
    const input = await readJson(request, consentSchema);
    const consent = await repo.grantConsent({
      owner_id: profile.id,
      subject: "member",
      version: input.version,
    });
    return NextResponse.json({
      consent: consentDto(true, consent.version, consent.granted_at),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
