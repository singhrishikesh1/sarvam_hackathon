import { logInfo, logWarn } from "@/lib/server/log";

export type SarvamProduct =
  | "saaras"
  | "mayura"
  | "bulbul"
  | "sarvam-105b"
  | "prism"
  | "document-ai"
  | "dictate"
  | "token-factory"
  | "voice-cloning";

export class SarvamError extends Error {
  /** HTTP status Aangan should return to its own caller. */
  readonly status: number;
  readonly code: string;
  readonly product: SarvamProduct;
  readonly providerStatus: number | null;
  readonly providerMessage: string | null;
  readonly requestId: string | null;

  constructor(input: {
    message: string;
    status: number;
    code: string;
    product: SarvamProduct;
    providerStatus?: number | null;
    providerMessage?: string | null;
    requestId?: string | null;
  }) {
    super(input.message);
    this.name = "SarvamError";
    this.status = input.status;
    this.code = input.code;
    this.product = input.product;
    this.providerStatus = input.providerStatus ?? null;
    this.providerMessage = input.providerMessage ?? null;
    this.requestId = input.requestId ?? null;
  }
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type SleepLike = (ms: number) => Promise<void>;

export interface SarvamHttpOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  sleepImpl?: SleepLike;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

export interface SarvamRequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: BodyInit;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxRetries?: number;
}

function providerMessageFromBody(text: string): string | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const nested = parsed.error;
    if (nested && typeof nested === "object") {
      const message = (nested as Record<string, unknown>).message;
      if (typeof message === "string") return message.slice(0, 300);
    }
    if (typeof parsed.message === "string") return parsed.message.slice(0, 300);
    if (typeof parsed.detail === "string") return parsed.detail.slice(0, 300);
  } catch {
    // not JSON
  }
  return text.slice(0, 300);
}

function mapProviderFailure(
  product: SarvamProduct,
  status: number,
  providerMessage: string | null,
  requestId: string | null,
): SarvamError {
  if (status === 401 || status === 403) {
    return new SarvamError({
      message: "Sarvam rejected the server's API key. Check SARVAM_API_KEY.",
      status: 502,
      code: "sarvam_auth_failed",
      product,
      providerStatus: status,
      providerMessage,
      requestId,
    });
  }
  if (status === 402) {
    return new SarvamError({
      message: "Sarvam credits are exhausted. Add credits in the Sarvam dashboard.",
      status: 402,
      code: "sarvam_credits_exhausted",
      product,
      providerStatus: status,
      providerMessage,
      requestId,
    });
  }
  if (status === 429) {
    return new SarvamError({
      message: "Sarvam is rate limiting requests. Please try again in a minute.",
      status: 429,
      code: "sarvam_rate_limited",
      product,
      providerStatus: status,
      providerMessage,
      requestId,
    });
  }
  if (status === 400 || status === 422) {
    return new SarvamError({
      message: `Sarvam couldn't process this request${providerMessage ? `: ${providerMessage}` : "."}`,
      status: 422,
      code: "sarvam_invalid_request",
      product,
      providerStatus: status,
      providerMessage,
      requestId,
    });
  }
  return new SarvamError({
    message: "Sarvam is having trouble right now. Please try again in a moment.",
    status: 502,
    code: "sarvam_unavailable",
    product,
    providerStatus: status,
    providerMessage,
    requestId,
  });
}

/**
 * Shared transport for every Sarvam product client:
 * - timeout on every request
 * - one retry on 429 or 5xx
 * - safe structured logging (never keys, audio, transcripts or request bodies)
 */
export class SarvamHttp {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly fetchImpl: FetchLike;
  readonly sleepImpl: SleepLike;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  readonly retryDelayMs: number;

  constructor(options: SarvamHttpOptions) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? "https://api.sarvam.ai").replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.sleepImpl =
      options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxRetries = options.maxRetries ?? 1;
    this.retryDelayMs = options.retryDelayMs ?? 400;
  }

  private async waitBeforeRetry(attempt: number, response: Response): Promise<void> {
    const retryAfter = response.headers.get("retry-after");
    const seconds = retryAfter ? Number(retryAfter) : NaN;
    const delay =
      Number.isFinite(seconds) && seconds >= 0
        ? Math.min(seconds * 1000, 2000)
        : this.retryDelayMs * (attempt + 1);
    await this.sleepImpl(delay);
  }

  async request(
    product: SarvamProduct,
    path: string,
    options: SarvamRequestOptions = {},
  ): Promise<Response> {
    const method = options.method ?? "POST";
    const url = `${this.baseUrl}${path}`;
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    const maxRetries = options.maxRetries ?? this.maxRetries;
    const attempts = Math.max(0, maxRetries) + 1;
    const headers: Record<string, string> = {
      "api-subscription-key": this.apiKey,
      ...(options.headers ?? {}),
    };

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const startedAt = Date.now();
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers,
          body: options.body,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const isTimeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        logWarn("sarvam", "request did not complete", {
          product,
          method,
          path,
          attempt: attempt + 1,
          ms: Date.now() - startedAt,
          reason: isTimeout ? "timeout" : "network_error",
        });
        throw new SarvamError({
          message: isTimeout
            ? "Sarvam took too long to answer. Please try again."
            : "Couldn't reach Sarvam. Check the network and try again.",
          status: 502,
          code: "sarvam_unreachable",
          product,
        });
      }

      if (response.ok) {
        if (attempt > 0) {
          logInfo("sarvam", "request succeeded after retry", {
            product,
            method,
            path,
            attempt: attempt + 1,
            ms: Date.now() - startedAt,
          });
        }
        return response;
      }

      const requestId = response.headers.get("x-request-id");
      const providerMessage = providerMessageFromBody(await response.text().catch(() => ""));
      const retryable = response.status === 429 || response.status >= 500;

      if (retryable && attempt < attempts - 1) {
        logWarn("sarvam", "request failed; retrying once", {
          product,
          method,
          path,
          status: response.status,
          attempt: attempt + 1,
          requestId: requestId ?? undefined,
        });
        await this.waitBeforeRetry(attempt, response);
        continue;
      }

      const failure = mapProviderFailure(product, response.status, providerMessage, requestId);
      logWarn("sarvam", "request failed", {
        product,
        method,
        path,
        status: response.status,
        attempt: attempt + 1,
        ms: Date.now() - startedAt,
        requestId: requestId ?? undefined,
        code: failure.code,
      });
      throw failure;
    }

    throw new SarvamError({
      message: "Sarvam is having trouble right now. Please try again in a moment.",
      status: 502,
      code: "sarvam_unavailable",
      product,
    });
  }

  async postJson<T>(product: SarvamProduct, path: string, body: unknown, options: SarvamRequestOptions = {}): Promise<T> {
    const response = await this.request(product, path, {
      ...options,
      method: "POST",
      headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  }

  async getJson<T>(product: SarvamProduct, path: string, options: SarvamRequestOptions = {}): Promise<T> {
    const response = await this.request(product, path, { ...options, method: "GET" });
    return (await response.json()) as T;
  }

  async postForm<T>(product: SarvamProduct, path: string, form: FormData, options: SarvamRequestOptions = {}): Promise<T> {
    const response = await this.request(product, path, {
      ...options,
      method: "POST",
      body: form,
    });
    return (await response.json()) as T;
  }
}
