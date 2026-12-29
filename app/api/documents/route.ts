import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { requireProfile } from "@/lib/auth";
import { getRepo } from "@/lib/db";
import { toDocumentDto } from "@/lib/dto";
import { enforceRateLimits, ipBucket, tokenBucket, userBucket, type RateLimitInput } from "@/lib/rate-limit";
import { requireElderConsent, requireOwnedElder, resolveElderByToken } from "@/lib/server/access";
import { errorResponse, readJson } from "@/lib/server/api";
import { getSarvamClients } from "@/lib/sarvam";
import { estimateSpeechSeconds } from "@/lib/sarvam/text";
import { getStorage } from "@/lib/storage";
import { assertPathPrefix, assertStoredFileAllowed } from "@/lib/upload-rules";
import { documentCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = await readJson(request, documentCreateSchema);
    const repo = getRepo();
    const limits: RateLimitInput[] = [];

    let elder;
    if (input.token) {
      elder = await resolveElderByToken(repo, input.token);
      await requireElderConsent(repo, elder);
      limits.push(
        { repo, bucket: tokenBucket(input.token, "document"), limit: 10, windowSeconds: 600 },
        { repo, bucket: ipBucket(request, "document"), limit: 30, windowSeconds: 600 },
      );
    } else {
      const { profile } = await requireProfile();
      elder = await requireOwnedElder(repo, profile.id, input.elderId ?? "");
      limits.push(
        { repo, bucket: userBucket(profile.id, "document"), limit: 10, windowSeconds: 600 },
        { repo, bucket: ipBucket(request, "document"), limit: 30, windowSeconds: 600 },
      );
    }
    await enforceRateLimits(limits);

    assertPathPrefix(input.filePath, `documents/${elder.id}`);

    const storage = getStorage();
    const file = await storage.download(input.filePath);
    assertStoredFileAllowed("document", file.contentType, file.bytes.length);
    const filename = input.filePath.split("/").pop() || "paper";
    const sarvam = getSarvamClients();

    const parsed = await sarvam.documentAi.parse({
      bytes: file.bytes,
      filename,
      contentType: file.contentType,
      languageCode: elder.language,
    });

    const translation =
      parsed.languageCode === elder.language
        ? { translatedText: parsed.text }
        : await sarvam.mayura.translate({
            text: parsed.text,
            sourceLanguageCode: parsed.languageCode,
            targetLanguageCode: elder.language,
            mode: "formal",
          });

    const speech = await sarvam.bulbul.synthesize({
      text: translation.translatedText,
      languageCode: elder.language,
      voiceGender: "female",
    });

    const audioPath = `documents/${elder.id}/${randomUUID()}.mp3`;
    await storage.upload(audioPath, speech.bytes, speech.contentType);

    const document = await repo.createDocument({
      elder_id: elder.id,
      file_path: input.filePath,
      extracted_text: parsed.text,
      translated_text: translation.translatedText,
      audio_path: audioPath,
      title: (input.title ?? filename).slice(0, 120),
      audio_duration: estimateSpeechSeconds(translation.translatedText),
    });
    return NextResponse.json({ document: await toDocumentDto(document) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
