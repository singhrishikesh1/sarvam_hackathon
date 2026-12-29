import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { requireOwnedElder } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { getSarvamClients } from "@/lib/sarvam";
import { elderActionSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((Date.now() - then) / 86_400_000));
}

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "starters"), limit: 20, windowSeconds: 600 },
      { repo, bucket: ipBucket(request, "starters"), limit: 40, windowSeconds: 600 },
    ]);
    const { elderId } = await readJson(request, elderActionSchema);
    const elder = await requireOwnedElder(repo, profile.id, elderId);
    const [messages, reminders] = await Promise.all([
      repo.listMessages(elder.id),
      repo.listReminders(elder.id),
    ]);
    const latest = messages[messages.length - 1] ?? null;
    const lastText = latest ? latest.translated_text ?? latest.transcript ?? null : null;

    const starters = await getSarvamClients().tokenFactory.starters({
      elderName: elder.name,
      relation: elder.relation,
      outputLanguage: profile.language,
      daysSinceContact: daysSince(elder.last_contact_at),
      lastMessage: lastText ? lastText.slice(0, 400) : null,
      openReminders: reminders
        .filter((reminder) => !reminder.done)
        .slice(0, 5)
        .map((reminder) => ({ text: reminder.text, dueDate: reminder.due_date })),
    });
    return NextResponse.json({ starters });
  } catch (error) {
    return errorResponse(error);
  }
}
