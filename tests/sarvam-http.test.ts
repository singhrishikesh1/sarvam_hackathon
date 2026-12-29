import { afterEach, describe, expect, it, vi } from "vitest";

import { SarvamError, SarvamHttp } from "@/lib/sarvam/http";

const API_KEY = "secret-test-key";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SarvamHttp", () => {
  it("retries once on 500 and succeeds on the second attempt", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "temporary" } }, 500))
      .mockResolvedValueOnce(json({ ok: true }, 200));
    const sleepImpl = vi.fn(async () => undefined);
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl, sleepImpl, retryDelayMs: 1 });

    const response = await http.request("saaras", "/speech-to-text", { method: "GET" });
    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleepImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1].headers["api-subscription-key"]).toBe(API_KEY);
  });

  it("retries once on 429 and honours Retry-After", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "slow down" } }, 429, { "retry-after": "0" }))
      .mockResolvedValueOnce(json({ ok: true }, 200));
    const sleepImpl = vi.fn(async () => undefined);
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl, sleepImpl });

    const response = await http.request("prism", "/v2/systemone", { method: "POST", body: "{}" });
    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleepImpl).toHaveBeenCalledWith(0);
  });

  it("does not retry a 400 and maps it to a safe 422 error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ error: { message: "bad input" } }, 400));
    const sleepImpl = vi.fn(async () => undefined);
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl, sleepImpl });

    await expect(http.request("mayura", "/translate", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 422,
      code: "sarvam_invalid_request",
      providerStatus: 400,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleepImpl).not.toHaveBeenCalled();
  });

  it("stops after one retry when the provider keeps failing with 5xx", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ error: { message: "down" } }, 503));
    const sleepImpl = vi.fn(async () => undefined);
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl, sleepImpl });

    await expect(http.request("bulbul", "/text-to-speech", { method: "POST", body: "{}" })).rejects.toBeInstanceOf(SarvamError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleepImpl).toHaveBeenCalledTimes(1);
  });

  it("does not retry a network timeout and returns a safe error", async () => {
    const timeout = Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" });
    const fetchImpl = vi.fn().mockRejectedValue(timeout);
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl });

    await expect(http.request("dictate", "/v2/dictate", { method: "POST", body: "{}" })).rejects.toMatchObject({
      status: 502,
      code: "sarvam_unreachable",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("logs safe fields only, never the API key or request body", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn().mockResolvedValue(json({ error: { message: "bad" } }, 400));
    const http = new SarvamHttp({ apiKey: API_KEY, fetchImpl });

    await expect(
      http.request("mayura", "/translate", {
        method: "POST",
        body: JSON.stringify({ input: "private family message" }),
      }),
    ).rejects.toBeInstanceOf(SarvamError);

    const logged = warn.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).not.toContain(API_KEY);
    expect(logged).not.toContain("private family message");
    expect(logged).toContain("/translate");
    expect(logged).toContain("sarvam_invalid_request");
  });
});
