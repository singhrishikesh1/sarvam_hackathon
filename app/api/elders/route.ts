import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toElderDetailDto, toElderSummaryDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, readJson } from "@/lib/server/api";
import { getElderLinkTtlDays } from "@/lib/server/env";
import { generateElderToken, hashElderToken } from "@/lib/server/security";
import { createElderSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    const elders = await repo.listElders(profile.id);
    const summaries = await Promise.all(
      elders.map(async (elder) => {
        const [messages, reminders] = await Promise.all([
          repo.listMessages(elder.id),
          repo.listReminders(elder.id),
        ]);
        const latest = messages[messages.length - 1] ?? null;
        const openReminderCount = reminders.filter((reminder) => !reminder.done).length;
        return toElderSummaryDto(elder, latest, openReminderCount);
      }),
    );
    return NextResponse.json({ elders: summaries });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "elder_create"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "elder_create"), limit: 20, windowSeconds: 3600 },
    ]);
    const input = await readJson(request, createElderSchema);

    const elder = await repo.createElder({
      owner_id: profile.id,
      name: input.name,
      relation: input.relationship,
      language: input.languageCode,
    });

    const token = generateElderToken();
    const expiresAt = new Date(Date.now() + getElderLinkTtlDays() * 86_400_000).toISOString();
    await repo.createElderLink({
      elder_id: elder.id,
      token_hash: hashElderToken(token),
      expires_at: expiresAt,
    });

    const detail = await toElderDetailDto({
      elder,
      messages: [],
      reminders: [],
      documents: [],
    });
    // The plaintext token is returned only here, at creation. Only its hash is stored.
    return NextResponse.json({ elder: { ...detail, elder: { ...detail.elder, token } } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
