import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { requireOwnedElder } from "@/lib/server/access";
import { errorResponse } from "@/lib/server/api";
import { getAppUrl, getElderLinkTtlDays } from "@/lib/server/env";
import { generateElderToken, hashElderToken } from "@/lib/server/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Regenerate: revoke every active link for this elder, then issue one new link. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { profile } = await requireProfile();
    const repo = getRepo();
    const elder = await requireOwnedElder(repo, profile.id, id);
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "link"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "link"), limit: 20, windowSeconds: 3600 },
    ]);

    await repo.revokeElderLinks(elder.id, new Date().toISOString());
    const token = generateElderToken();
    const expiresAt = new Date(Date.now() + getElderLinkTtlDays() * 86_400_000).toISOString();
    await repo.createElderLink({
      elder_id: elder.id,
      token_hash: hashElderToken(token),
      expires_at: expiresAt,
    });
    return NextResponse.json({
      token,
      url: `${getAppUrl()}/e/${token}`,
      expiresAt,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Revoke every active link for this elder. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { profile } = await requireProfile();
    const repo = getRepo();
    const elder = await requireOwnedElder(repo, profile.id, id);
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "link"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "link"), limit: 20, windowSeconds: 3600 },
    ]);
    const revoked = await repo.revokeElderLinks(elder.id, new Date().toISOString());
    return NextResponse.json({ revoked: true, count: revoked });
  } catch (error) {
    return errorResponse(error);
  }
}
