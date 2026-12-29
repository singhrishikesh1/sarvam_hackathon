import { getSarvamApiKey } from "@/lib/server/env";
import { BulbulClient } from "./bulbul";
import { DictateClient } from "./dictate";
import { DocumentAiClient } from "./documentAi";
import { SarvamHttp } from "./http";
import { MayuraClient } from "./mayura";
import { PrismClient } from "./prism";
import { SaarasClient } from "./saaras";
import { Sarvam105BClient } from "./sarvam105b";
import { TokenFactoryClient } from "./tokenFactory";
import { VoiceCloningClient } from "./voiceCloning";

export interface SarvamModels {
  saaras: string;
  mayura: string;
  bulbul: string;
  sarvam105b: string;
  prism: string;
  documentAi: string;
  dictate: string | undefined;
  tokenFactory: string;
  speakerFemale: string;
  speakerMale: string;
}

export interface SarvamClients {
  saaras: SaarasClient;
  mayura: MayuraClient;
  bulbul: BulbulClient;
  sarvam105b: Sarvam105BClient;
  prism: PrismClient;
  documentAi: DocumentAiClient;
  dictate: DictateClient;
  tokenFactory: TokenFactoryClient;
  voiceCloning: VoiceCloningClient;
}

export interface CreateSarvamOptions {
  apiKey?: string;
  baseUrl?: string;
  fetchImpl?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  sleepImpl?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxRetries?: number;
  models?: Partial<SarvamModels>;
}

function modelsFromEnv(): SarvamModels {
  return {
    saaras: process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    mayura: process.env.SARVAM_TRANSLATE_MODEL?.trim() || "mayura:v1",
    bulbul: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v4-flash",
    sarvam105b: process.env.SARVAM_CHAT_MODEL?.trim() || "sarvam-105b",
    prism: process.env.SARVAM_PRISM_MODEL?.trim() || "sarvam-prism",
    documentAi: process.env.SARVAM_DOC_AI_MODEL?.trim() || "sarvam-vision-v1",
    dictate: process.env.SARVAM_DICTATE_MODEL?.trim() || undefined,
    tokenFactory: process.env.SARVAM_STARTERS_MODEL?.trim() || "glm5.3-flash",
    speakerFemale: process.env.SARVAM_TTS_SPEAKER_FEMALE?.trim() || "kavya_hi_conversational",
    speakerMale: process.env.SARVAM_TTS_SPEAKER_MALE?.trim() || "shubh_hi_ecomm",
  };
}

export function createSarvamClients(options: CreateSarvamOptions = {}): SarvamClients {
  const apiKey = options.apiKey ?? getSarvamApiKey();
  const models = { ...modelsFromEnv(), ...(options.models ?? {}) };
  const http = new SarvamHttp({
    apiKey,
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
    sleepImpl: options.sleepImpl,
    timeoutMs: options.timeoutMs ?? 30_000,
    maxRetries: options.maxRetries ?? 1,
  });
  return {
    saaras: new SaarasClient(http, models.saaras),
    mayura: new MayuraClient(http, models.mayura),
    bulbul: new BulbulClient(http, {
      model: models.bulbul,
      speakerFemale: models.speakerFemale,
      speakerMale: models.speakerMale,
    }),
    sarvam105b: new Sarvam105BClient(http, models.sarvam105b),
    prism: new PrismClient(http, models.prism),
    documentAi: new DocumentAiClient(http, models.documentAi),
    dictate: new DictateClient(http, models.dictate),
    tokenFactory: new TokenFactoryClient(http, models.tokenFactory),
    voiceCloning: new VoiceCloningClient(http),
  };
}

let clients: SarvamClients | null = null;

export function getSarvamClients(): SarvamClients {
  if (!clients) clients = createSarvamClients();
  return clients;
}

export { SarvamError, SarvamHttp } from "./http";
export type { SpeechAudio } from "./bulbul";
export type { SummaryResult } from "./sarvam105b";
export { SummaryResultSchema } from "./sarvam105b";
