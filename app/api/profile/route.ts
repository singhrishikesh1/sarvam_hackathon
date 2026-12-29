import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toProfileDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, readJson } from "@/lib/server/api";
import { profileUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user, profile } = await requireProfile();
    return NextResponse.json({ profile: toProfileDto(profile, user.email ?? "") });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { user, profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "profile_update"), limit: 30, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "profile_update"), limit: 60, windowSeconds: 3600 },
    ]);
    const input = await readJson(request, profileUpdateSchema);
    const updated = await repo.updateProfile(profile.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.languageCode !== undefined ? { language: input.languageCode } : {}),
    });
    return NextResponse.json({ profile: toProfileDto(updated, user.email ?? "") });
  } catch (error) {
    return errorResponse(error);
  }
}
