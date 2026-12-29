import type { LanguageCode } from "@/lib/languages";
import { SarvamError, type SarvamHttp } from "./http";
import { fileFromBytes } from "./file";

export interface DictateResult {
  text: string;
  transcript: string;
  degraded: string | null;
}

/** Dictate: POST /v2/dictate (multipart). Odia is or-IN here. */
export class DictateClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly model?: string,
  ) {}

  async transcribe(input: {
    bytes: Buffer;
    filename: string;
    contentType: string;
    languageCode: LanguageCode;
  }): Promise<DictateResult> {
    const form = new FormData();
    form.append("file", fileFromBytes(input.bytes, input.filename, input.contentType));
    form.append("language_code", input.languageCode === "od-IN" ? "or-IN" : input.languageCode);
    form.append("mode", input.languageCode === "en-IN" ? "transcribe" : "codemix");
    form.append("style", JSON.stringify({ preset: "clean" }));
    if (this.model) form.append("model", this.model);

    const response = await this.http.postForm<{
      text?: string;
      transcript?: string;
      degraded?: string | null;
    }>("dictate", "/v2/dictate", form, { timeoutMs: 30_000 });

    const text = response.text?.trim();
    if (!text) {
      throw new SarvamError({
        message: "Dictate didn't hear words in that recording. Try again.",
        status: 422,
        code: "dictate_empty",
        product: "dictate",
      });
    }
    return {
      text,
      transcript: response.transcript?.trim() || text,
      degraded: response.degraded ?? null,
    };
  }
}

