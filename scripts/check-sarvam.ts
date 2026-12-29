/**
 * Real Sarvam API smoke check. This spends credits.
 *
 *   npm run check:sarvam
 *
 * It calls every product client with a tiny, safe sample and prints PASS/FAIL.
 * Voice cloning is skipped unless SARVAM_CHECK_VOICE_SAMPLE points to a
 * 5-15 second WAV/MP3 of your own voice (it is never created from TTS audio).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

import { readFile } from "node:fs/promises";
import path from "node:path";

import { createSarvamClients, type SarvamClients } from "@/lib/sarvam";
import { makeSimplePdf } from "@/lib/simple-pdf";

type Result = { name: string; status: "PASS" | "FAIL" | "SKIP"; detail: string };
const results: Result[] = [];

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 300);
  return String(error).slice(0, 300);
}

async function check(name: string, work: () => Promise<string>): Promise<void> {
  try {
    const detail = await work();
    results.push({ name, status: "PASS", detail });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    const detail = messageOf(error);
    results.push({ name, status: "FAIL", detail });
    console.error(`FAIL  ${name} — ${detail}`);
  }
}

function skip(name: string, detail: string): void {
  results.push({ name, status: "SKIP", detail });
  console.log(`SKIP  ${name} — ${detail}`);
}

function audioTypeFor(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".wav") return "audio/wav";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".m4a" || ext === ".mp4") return "audio/mp4";
  if (ext === ".ogg" || ext === ".opus") return "audio/ogg";
  if (ext === ".flac") return "audio/flac";
  return "application/octet-stream";
}

async function checkVoiceCloning(clients: SarvamClients, samplePath: string | undefined): Promise<void> {
  if (!samplePath) {
    skip(
      "Voice Cloning (create + speak + delete)",
      "set SARVAM_CHECK_VOICE_SAMPLE to a 5-15 second WAV/MP3 of your own voice",
    );
    return;
  }
  await check("Voice Cloning (create + speak + delete)", async () => {
    const bytes = await readFile(samplePath);
    const filename = path.basename(samplePath);
    const created = await clients.voiceCloning.createVoice({
      bytes,
      filename,
      contentType: audioTypeFor(filename),
      name: `Aangan check ${new Date().toISOString()}`,
      languageCode: "hi-IN",
    });
    try {
      const speech = await clients.voiceCloning.synthesize({
        voiceId: created.voiceId,
        text: "नमस्ते, यह मेरी आवाज़ है।",
        languageCode: "hi-IN",
      });
      return `voice ${created.voiceId}, ${speech.bytes.length} bytes`;
    } finally {
      await clients.voiceCloning.deleteVoice(created.voiceId);
    }
  });
}

async function main() {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    console.error("Set SARVAM_API_KEY before running npm run check:sarvam.");
    process.exit(1);
  }
  const clients = createSarvamClients({ apiKey });

  console.log("Aangan real Sarvam API check (this spends credits)\n");

  let speech: { bytes: Buffer; contentType: string } | null = null;

  await check("Bulbul (text-to-speech)", async () => {
    speech = await clients.bulbul.synthesize({
      text: "नमस्ते, मैं ठीक हूँ। आज मौसम अच्छा है।",
      languageCode: "hi-IN",
    });
    return `${speech.bytes.length} bytes, ${speech.contentType}`;
  });

  await check("Saaras (speech-to-text)", async () => {
    if (!speech) throw new Error("Skipped because Bulbul did not produce audio.");
    const result = await clients.saaras.transcribe({
      bytes: speech.bytes,
      filename: "sample.mp3",
      contentType: speech.contentType,
    });
    return `heard ${JSON.stringify(result.transcript.slice(0, 80))}`;
  });

  await check("Mayura / Sarvam Translate", async () => {
    const result = await clients.mayura.translate({
      text: "Good morning. Did you take your medicine?",
      sourceLanguageCode: "en-IN",
      targetLanguageCode: "hi-IN",
    });
    return JSON.stringify(result.translatedText.slice(0, 80));
  });

  await check("Sarvam 105B (summary + reminders JSON)", async () => {
    const result = await clients.sarvam105b.summarizeAndExtract({
      elderName: "Sunita Sharma",
      relation: "Maa",
      sender: "elder",
      text: "Maa said she took her medicine and has a doctor visit on Tuesday at 10 am. She asked you not to worry.",
      outputLanguage: "en-IN",
      openReminders: [{ text: "Ask how the doctor visit went", dueDate: null }],
    });
    return `${result.reminders.length} reminder(s): ${JSON.stringify(result.summary.slice(0, 80))}`;
  });

  await check("Prism (call-today score)", async () => {
    const result = await clients.prism.scoreCall({
      elderName: "Sunita Sharma",
      relation: "Maa",
      daysSinceLastContact: 6,
      sender: "elder",
      text: "Maa said she is doing well and has a doctor visit on Tuesday.",
      summary: "Maa is doing well; doctor visit on Tuesday.",
      openReminders: [{ text: "Ask how the doctor visit went", dueDate: null }],
    });
    return `callToday=${result.callToday.toFixed(3)}, action=${result.action}, confidence=${result.confidence.toFixed(3)}`;
  });

  await check("Token Factory (starters)", async () => {
    const starters = await clients.tokenFactory.starters({
      elderName: "Sunita Sharma",
      relation: "Maa",
      outputLanguage: "en-IN",
      daysSinceContact: 6,
      lastMessage: "Maa said she took her medicine and has a doctor visit on Tuesday.",
      openReminders: [{ text: "Ask how the doctor visit went", dueDate: null }],
    });
    return `${starters.length} line(s): ${JSON.stringify(starters[0]?.slice(0, 80) ?? "")}`;
  });

  await check("Dictate", async () => {
    if (!speech) throw new Error("Skipped because Bulbul did not produce audio.");
    const result = await clients.dictate.transcribe({
      bytes: speech.bytes,
      filename: "sample.mp3",
      contentType: speech.contentType,
      languageCode: "hi-IN",
    });
    return JSON.stringify(result.text.slice(0, 80));
  });

  await check("Document AI (parse PDF)", async () => {
    const pdf = makeSimplePdf(
      "Aangan test document. Please visit the clinic on Tuesday at 10 am. Bring your medicine list.",
    );
    const result = await clients.documentAi.parse({
      bytes: pdf,
      filename: "aangan-check.pdf",
      contentType: "application/pdf",
      languageCode: "en-IN",
    });
    return `${result.pages} page(s): ${JSON.stringify(result.text.slice(0, 90))}`;
  });

  await checkVoiceCloning(clients, process.env.SARVAM_CHECK_VOICE_SAMPLE?.trim() || undefined);

  const failed = results.filter((result) => result.status === "FAIL");
  const passed = results.filter((result) => result.status === "PASS");
  const skipped = results.filter((result) => result.status === "SKIP");
  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
