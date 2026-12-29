import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toReminderDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { requireOwnedReminder } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { reminderPatchSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { profile } = await requireProfile();
    const repo = getRepo();
    await requireOwnedReminder(repo, profile.id, id);
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "reminder"), limit: 120, windowSeconds: 600 },
      { repo, bucket: ipBucket(request, "reminder"), limit: 240, windowSeconds: 600 },
    ]);
    const input = await readJson(request, reminderPatchSchema);
    const updated = await repo.updateReminder(id, { done: input.done });
    return NextResponse.json({ reminder: toReminderDto(updated) });
  } catch (error) {
    return errorResponse(error);
  }
}
