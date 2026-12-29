import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toVoiceDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, userBucket } from "@/lib/rate-limit";
import { errorResponse, readJson, AppError } from "@/lib/server/api";
import { logWarn } from "@/lib/server/log";
import { getSarvamClients } from "@/lib/sarvam";
import { getStorage } from "@/lib/storage";
import { assertPathPrefix, assertStoredFileAllowed } from "@/lib/upload-rules";
import { voiceCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { profile } = await requireProfile();
    const voice = await getRepo().getVoiceByOwner(profile.id);
    return NextResponse.json({ voice: toVoiceDto(voice) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "voice_create"), limit: 3, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "voice_create"), limit: 6, windowSeconds: 3600 },
    ]);
    const input = await readJson(request, voiceCreateSchema);
    assertPathPrefix(input.audioPath, `voices/${profile.id}`);

    const existing = await repo.getVoiceByOwner(profile.id);
    if (existing) {
      throw new AppError("Delete your current cloned voice before recording a new one.", {
        status: 409,
        code: "voice_exists",
      });
    }

    const storage = getStorage();
    const file = await storage.download(input.audioPath);
    assertStoredFileAllowed("voice", file.contentType, file.bytes.length);
    const filename = input.audioPath.split("/").pop() || "consent.wav";
    const sarvam = getSarvamClients();

    const created = await sarvam.voiceCloning.createVoice({
      bytes: file.bytes,
      filename,
      contentType: file.contentType,
      name: `Aangan ${profile.name || "member"}`,
      languageCode: profile.language,
    });

    const voice = await repo.createVoice({
      owner_id: profile.id,
      sarvam_voice_id: created.voiceId,
      consent_at: new Date().toISOString(),
      audio_path: input.audioPath,
    });
    return NextResponse.json({ voice: toVoiceDto(voice) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { profile } = await requireProfile();
    const repo = getRepo();
    await enforceRateLimits([
      { repo, bucket: userBucket(profile.id, "voice_delete"), limit: 10, windowSeconds: 3600 },
      { repo, bucket: ipBucket(request, "voice_delete"), limit: 20, windowSeconds: 3600 },
    ]);
    const voice = await repo.getVoiceByOwner(profile.id);
    if (!voice) {
      throw new AppError("You don't have a cloned voice saved.", {
        status: 404,
        code: "voice_not_found",
      });
    }

    await getSarvamClients().voiceCloning.deleteVoice(voice.sarvam_voice_id);

    if (voice.audio_path) {
      try {
        await getStorage().remove([voice.audio_path]);
      } catch (error) {
        logWarn("voice", "sample cleanup failed after remote delete", {
          message: error instanceof Error ? error.message.slice(0, 200) : undefined,
        });
      }
    }
    await repo.deleteVoiceByOwner(profile.id);
    return NextResponse.json({ voice: { status: "none", createdAt: null } });
  } catch (error) {
    return errorResponse(error);
  }
}
