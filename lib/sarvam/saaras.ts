import { SarvamError, type SarvamHttp } from "./http";
import { fileFromBytes } from "./file";

export interface SaarasResult {
  transcript: string;
  languageCode: string | null;
}

/** Saaras v4: POST /speech-to-text (multipart). */
export class SaarasClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly model = "saaras:v4",
  ) {}

  async transcribe(input: {
    bytes: Buffer;
    filename: string;
    contentType: string;
  }): Promise<SaarasResult> {
    const form = new FormData();
    form.append("file", fileFromBytes(input.bytes, input.filename, input.contentType));
    form.append("model", this.model);
    form.append("mode", "transcribe");

    const response = await this.http.postForm<{
      transcript?: string;
      language_code?: string | null;
    }>("saaras", "/speech-to-text", form, { timeoutMs: 30_000 });

    const transcript = response.transcript?.trim();
    if (!transcript) {
      throw new SarvamError({
        message: "We couldn't hear words in that recording. Try again a little closer to the mic.",
        status: 422,
        code: "empty_transcript",
        product: "saaras",
      });
    }
    return { transcript, languageCode: response.language_code ?? null };
  }
}
