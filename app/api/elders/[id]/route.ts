import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toElderDetailDto } from "@/lib/dto";
import { requireOwnedElder } from "@/lib/server/access";
import { errorResponse } from "@/lib/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { profile } = await requireProfile();
    const repo = getRepo();
    const elder = await requireOwnedElder(repo, profile.id, id);
    const [messages, reminders, documents] = await Promise.all([
      repo.listMessages(elder.id),
      repo.listReminders(elder.id),
      repo.listDocuments(elder.id),
    ]);
    const detail = await toElderDetailDto({ elder, messages, reminders, documents });
    return NextResponse.json({ elder: detail });
  } catch (error) {
    return errorResponse(error);
  }
}
