import type { LanguageCode } from "@/lib/languages";
import { SarvamError, type SarvamHttp } from "./http";
import { chunkText } from "./text";

export interface MayuraResult {
  translatedText: string;
  sourceLanguageCode: string | null;
}

/** Sarvam Translate / Mayura: POST /translate (JSON). */
export class MayuraClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly model = "mayura:v1",
  ) {}

  async translate(input: {
    text: string;
    sourceLanguageCode: LanguageCode | "auto";
    targetLanguageCode: LanguageCode;
    mode?: "formal" | "modern-colloquial";
  }): Promise<MayuraResult> {
    const text = input.text.trim();
    if (!text) return { translatedText: "", sourceLanguageCode: input.sourceLanguageCode };
    if (input.sourceLanguageCode !== "auto" && input.sourceLanguageCode === input.targetLanguageCode) {
      return { translatedText: text, sourceLanguageCode: input.sourceLanguageCode };
    }

    const chunks = chunkText(text, 950);
    const pieces: string[] = [];
    let detected: string | null = null;

    for (const chunk of chunks) {
      const response = await this.http.postJson<{
        translated_text?: string;
        source_language_code?: string;
      }>("mayura", "/translate", {
        input: chunk,
        source_language_code: input.sourceLanguageCode,
        target_language_code: input.targetLanguageCode,
        model: this.model,
        mode: input.mode ?? "modern-colloquial",
      });
      const piece = response.translated_text?.trim();
      if (!piece) {
        throw new SarvamError({
          message: "Sarvam returned an empty translation.",
          status: 502,
          code: "empty_translation",
          product: "mayura",
        });
      }
      pieces.push(piece);
      if (!detected && response.source_language_code) detected = response.source_language_code;
    }

    return { translatedText: pieces.join("\n\n"), sourceLanguageCode: detected };
  }
}
