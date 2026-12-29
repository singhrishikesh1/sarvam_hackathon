import type { LanguageCode } from "@/lib/languages";
import { SarvamError, type SarvamHttp } from "./http";
import { fileFromBytes } from "./file";
import { chunkText } from "./text";
import type { SpeechAudio } from "./bulbul";

/** Instant Voice Cloning: create, synthesize and delete a cloned voice. */
export class VoiceCloningClient {
  constructor(private readonly http: SarvamHttp) {}

  async createVoice(input: {
    bytes: Buffer;
    filename: string;
    contentType: string;
    name: string;
    languageCode: LanguageCode;
  }): Promise<{ voiceId: string; referenceText: string | null }> {
    const form = new FormData();
    form.append("file", fileFromBytes(input.bytes, input.filename, input.contentType));
    form.append("name", input.name.slice(0, 100));
    form.append("language", input.languageCode);
    form.append("style", "conversational");
    form.append("remove_background_noise", "true");

    const response = await this.http.postForm<{
      status?: string;
      data?: { voice_id?: string; reference_text?: string | null };
    }>("voice-cloning", "/voices/create", form, { timeoutMs: 45_000 });
    const voiceId = response.data?.voice_id;
    if (!voiceId) {
      throw new SarvamError({
        message: "Sarvam returned no cloned voice id.",
        status: 502,
        code: "voice_missing_id",
        product: "voice-cloning",
      });
    }
    return { voiceId, referenceText: response.data?.reference_text ?? null };
  }

  async synthesize(input: {
    voiceId: string;
    text: string;
    languageCode: LanguageCode;
  }): Promise<SpeechAudio> {
    const chunks = chunkText(input.text, 900);
    if (chunks.length === 0) {
      throw new SarvamError({
        message: "There is no text to read aloud.",
        status: 422,
        code: "empty_speech_text",
        product: "voice-cloning",
      });
    }
    const parts: Buffer[] = [];

    for (const chunk of chunks) {
      const form = new FormData();
      form.append("voice_id", input.voiceId);
      form.append("text", chunk);
      form.append("language_code", input.languageCode);
      form.append("output_audio_codec", "mp3");
      form.append("speech_sample_rate", "22050");
      form.append("enable_text_normalization", "true");

      const response = await this.http.postForm<{
        audio_b64?: string;
        audio?: string;
      }>("voice-cloning", "/voices/clone", form, { timeoutMs: 45_000 });
      const encoded = response.audio_b64 || response.audio;
      if (!encoded) {
        throw new SarvamError({
          message: "Sarvam returned no cloned audio.",
          status: 502,
          code: "empty_audio",
          product: "voice-cloning",
        });
      }
      parts.push(Buffer.from(encoded, "base64"));
    }

    return { bytes: Buffer.concat(parts), contentType: "audio/mpeg" };
  }

  async deleteVoice(voiceId: string): Promise<void> {
    try {
      await this.http.request("voice-cloning", `/voices/delete/${encodeURIComponent(voiceId)}`, {
        method: "DELETE",
        timeoutMs: 30_000,
      });
    } catch (error) {
      if (error instanceof SarvamError && error.providerStatus === 404) return;
      throw error;
    }
  }
}
