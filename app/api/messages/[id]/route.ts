import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toMessageDto } from "@/lib/dto";
import { requireOwnedMessage } from "@/lib/server/access";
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
    const { message } = await requireOwnedMessage(getRepo(), profile.id, id);
    return NextResponse.json({ message: await toMessageDto(message) });
  } catch (error) {
    return errorResponse(error);
  }
}
