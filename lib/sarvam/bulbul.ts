import type { LanguageCode } from "@/lib/languages";
import { SarvamError, type SarvamHttp } from "./http";
import { chunkText } from "./text";

export interface SpeechAudio {
  bytes: Buffer;
  contentType: string;
}

/** Bulbul v4 Flash: POST /text-to-speech (JSON, base64 WAV/MP3 in response). */
export class BulbulClient {
  constructor(
    private readonly http: SarvamHttp,
    private readonly options: {
      model?: string;
      speakerFemale?: string;
      speakerMale?: string;
    } = {},
  ) {}

  async synthesize(input: {
    text: string;
    languageCode: LanguageCode;
    voiceGender?: "female" | "male";
  }): Promise<SpeechAudio> {
    const chunks = chunkText(input.text, 2200);
    if (chunks.length === 0) {
      throw new SarvamError({
        message: "There is no text to read aloud.",
        status: 422,
        code: "empty_speech_text",
        product: "bulbul",
      });
    }

    const speaker =
      input.voiceGender === "male"
        ? this.options.speakerMale ?? "shubh_hi_ecomm"
        : this.options.speakerFemale ?? "kavya_hi_conversational";
    const parts: Buffer[] = [];

    for (const chunk of chunks) {
      const response = await this.http.postJson<{ audios?: string[] }>("bulbul", "/text-to-speech", {
        text: chunk,
        language_code: input.languageCode,
        model: this.options.model ?? "bulbul:v4-flash",
        speaker,
        speech_sample_rate: 22050,
        output_audio_codec: "mp3",
        enable_preprocessing: true,
      });
      const first = response.audios?.[0];
      if (!first) {
        throw new SarvamError({
          message: "Sarvam returned no audio.",
          status: 502,
          code: "empty_audio",
          product: "bulbul",
        });
      }
      parts.push(Buffer.from(first, "base64"));
    }

    return { bytes: Buffer.concat(parts), contentType: "audio/mpeg" };
  }
}
