import { beforeEach, describe, expect, it } from "vitest";

import { CONSENT_VERSION } from "@/lib/consent";
import { MemoryRepo } from "@/lib/db/memory";
import { enforceRateLimit, ipBucket, tokenBucket, userBucket } from "@/lib/rate-limit";
import { buildCsp } from "@/lib/security/csp";
import { isEntryPage, isMemberApi, isMutatingMethod, isOriginAllowed, isProtectedPage, requestOriginFromHeaders } from "@/lib/security/rules";
import {
  requireElderConsent,
  requireOwnedElder,
  requireOwnedMessage,
  requireOwnedReminder,
  resolveElderByToken,
} from "@/lib/server/access";
import { generateElderToken, hashElderToken } from "@/lib/server/security";
import { assertStoredFileAllowed } from "@/lib/upload-rules";

const DAY = 86_400_000;
const nowIso = () => new Date().toISOString();

beforeEach(() => {
  process.env.AANGAN_SECRET = "security-test-secret";
});

async function family(repo: MemoryRepo, id: string, relation: string) {
  const owner = await repo.getOrCreateProfile({ id: `owner-${id}`, name: `Owner ${id}`, language: "en-IN" });
  const elder = await repo.createElder({
    owner_id: owner.id,
    name: `Parent ${id}`,
    relation,
    language: "hi-IN",
  });
  return { owner, elder };
}

async function linkFor(repo: MemoryRepo, elderId: string, token: string, expiresAt: string) {
  return repo.createElderLink({ elder_id: elderId, token_hash: hashElderToken(token), expires_at: expiresAt });
}

describe("ownership: user A cannot read user B's data", () => {
  it("refuses another owner's elder, message and reminder", async () => {
    const repo = new MemoryRepo();
    const a = await family(repo, "a", "Maa");
    const b = await family(repo, "b", "Papa");
    const messageB = await repo.createMessage({ elder_id: b.elder.id, sender: "member", transcript: "private" });
    const reminderB = await repo.createReminder({ elder_id: b.elder.id, text: "private reminder" });

    expect((await repo.listElders(a.owner.id)).map((elder) => elder.id)).toEqual([a.elder.id]);
    await expect(requireOwnedElder(repo, a.owner.id, b.elder.id)).rejects.toMatchObject({
      status: 404,
      code: "elder_not_found",
    });
    await expect(requireOwnedMessage(repo, a.owner.id, messageB.id)).rejects.toMatchObject({
      status: 404,
      code: "elder_not_found",
    });
    await expect(requireOwnedReminder(repo, a.owner.id, reminderB.id)).rejects.toMatchObject({
      status: 404,
      code: "elder_not_found",
    });
    expect((await requireOwnedElder(repo, b.owner.id, b.elder.id)).id).toBe(b.elder.id);
  });
});

describe("elder links: 30-day expiry, revocation and regeneration", () => {
  it("resolves a live link and rejects an expired link", async () => {
    const repo = new MemoryRepo();
    const { elder } = await family(repo, "a", "Maa");
    const token = generateElderToken();
    expect(token.length).toBeGreaterThanOrEqual(43);
    await linkFor(repo, elder.id, token, new Date(Date.now() + 30 * DAY).toISOString());
    expect((await resolveElderByToken(repo, token)).id).toBe(elder.id);

    const expiredToken = generateElderToken();
    await linkFor(repo, elder.id, expiredToken, new Date(Date.now() - 1000).toISOString());
    await expect(resolveElderByToken(repo, expiredToken)).rejects.toMatchObject({
      status: 404,
      code: "link_invalid",
    });
  });

  it("rejects a revoked link and accepts only the regenerated one", async () => {
    const repo = new MemoryRepo();
    const { elder } = await family(repo, "a", "Maa");
    const oldToken = generateElderToken();
    await linkFor(repo, elder.id, oldToken, new Date(Date.now() + 30 * DAY).toISOString());

    await repo.revokeElderLinks(elder.id, nowIso());
    await expect(resolveElderByToken(repo, oldToken)).rejects.toMatchObject({ code: "link_invalid" });

    const newToken = generateElderToken();
    await linkFor(repo, elder.id, newToken, new Date(Date.now() + 30 * DAY).toISOString());
    expect((await resolveElderByToken(repo, newToken)).id).toBe(elder.id);
    await expect(resolveElderByToken(repo, oldToken)).rejects.toMatchObject({ code: "link_invalid" });
  });

  it("a link reaches one elder's thread only", async () => {
    const repo = new MemoryRepo();
    const a = await family(repo, "a", "Maa");
    const b = await family(repo, "b", "Papa");
    const tokenA = generateElderToken();
    const tokenB = generateElderToken();
    await linkFor(repo, a.elder.id, tokenA, new Date(Date.now() + 30 * DAY).toISOString());
    await linkFor(repo, b.elder.id, tokenB, new Date(Date.now() + 30 * DAY).toISOString());
    await repo.createMessage({ elder_id: a.elder.id, sender: "member", transcript: "for A" });
    await repo.createMessage({ elder_id: b.elder.id, sender: "member", transcript: "for B" });

    const elderA = await resolveElderByToken(repo, tokenA);
    expect(elderA.id).toBe(a.elder.id);
    expect((await repo.listMessages(elderA.id)).map((message) => message.transcript)).toEqual(["for A"]);
    const elderB = await resolveElderByToken(repo, tokenB);
    expect((await repo.listMessages(elderB.id)).map((message) => message.transcript)).toEqual(["for B"]);
  });
});

describe("consent", () => {
  it("requires the elder's consent before an elder action", async () => {
    const repo = new MemoryRepo();
    const { elder } = await family(repo, "a", "Maa");
    await expect(requireElderConsent(repo, elder)).rejects.toMatchObject({
      status: 403,
      code: "consent_required",
    });
    await repo.grantConsent({
      owner_id: elder.owner_id,
      elder_id: elder.id,
      subject: "elder",
      version: CONSENT_VERSION,
    });
    await expect(requireElderConsent(repo, elder)).resolves.toBeUndefined();
  });

  it("keeps member and elder consent separate", async () => {
    const repo = new MemoryRepo();
    const { owner, elder } = await family(repo, "a", "Maa");
    await repo.grantConsent({ owner_id: owner.id, subject: "member", version: CONSENT_VERSION });
    expect(await repo.getConsent(owner.id, null, "member")).toMatchObject({ version: CONSENT_VERSION });
    expect(await repo.getConsent(owner.id, elder.id, "elder")).toBeNull();
  });
});

describe("database-backed rate limits", () => {
  it("triggers a 429 after the limit in one window and recovers in the next", async () => {
    let nowMs = new Date("2026-12-26T12:00:00.000Z").getTime();
    const repo = new MemoryRepo(() => new Date(nowMs));
    const bucket = userBucket("user-a", "message");

    await enforceRateLimit({ repo, bucket, limit: 2, windowSeconds: 60 });
    await enforceRateLimit({ repo, bucket, limit: 2, windowSeconds: 60 });
    await expect(enforceRateLimit({ repo, bucket, limit: 2, windowSeconds: 60 })).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
    });

    nowMs += 61_000;
    await expect(enforceRateLimit({ repo, bucket, limit: 2, windowSeconds: 60 })).resolves.toMatchObject({
      allowed: true,
    });
  });

  it("uses separate buckets for users, tokens and hashed IPs", async () => {
    const repo = new MemoryRepo();
    const tokenA = tokenBucket("token-a", "reply");
    const tokenB = tokenBucket("token-b", "reply");
    expect(tokenA).not.toBe(tokenB);
    expect(tokenA).not.toContain("token-a");

    const requestA = new Request("https://aangan.test/api/e/x/reply", {
      headers: { "x-forwarded-for": "203.0.113.10" },
    });
    const requestB = new Request("https://aangan.test/api/e/x/reply", {
      headers: { "x-forwarded-for": "203.0.113.11" },
    });
    const bucketA = ipBucket(requestA, "reply");
    const bucketB = ipBucket(requestB, "reply");
    expect(bucketA).not.toBe(bucketB);
    expect(bucketA).not.toContain("203.0.113.10");

    await enforceRateLimit({ repo, bucket: tokenA, limit: 1, windowSeconds: 60 });
    await expect(enforceRateLimit({ repo, bucket: tokenA, limit: 1, windowSeconds: 60 })).rejects.toMatchObject({
      code: "rate_limited",
    });
    await expect(enforceRateLimit({ repo, bucket: tokenB, limit: 1, windowSeconds: 60 })).resolves.toMatchObject({
      allowed: true,
    });
  });
});

describe("request rules", () => {
  it("allows eval only in the development CSP and keeps Supabase in connect-src", () => {
    const dev = buildCsp(true);
    const prod = buildCsp(false);
    expect(dev).toContain("'unsafe-eval'");
    expect(prod).not.toContain("'unsafe-eval'");
    expect(dev).toContain("ws://localhost:*");
    expect(prod).not.toContain("ws://localhost:*");
    expect(prod).toContain("https://*.supabase.co");
    expect(prod).toContain("wss://*.supabase.co");
  });

  it("protects member pages and member APIs but not elder links", () => {
    expect(isProtectedPage("/home")).toBe(true);
    expect(isProtectedPage("/elder/new")).toBe(true);
    expect(isProtectedPage("/settings/consent")).toBe(true);
    expect(isProtectedPage("/e/abc")).toBe(false);
    expect(isProtectedPage("/")).toBe(false);
    expect(isEntryPage("/")).toBe(true);
    expect(isEntryPage("/login")).toBe(false);
    expect(isEntryPage("/home")).toBe(false);

    expect(isMemberApi("/api/elders")).toBe(true);
    expect(isMemberApi("/api/elders/123/link")).toBe(true);
    expect(isMemberApi("/api/messages/123/process")).toBe(true);
    expect(isMemberApi("/api/voice")).toBe(true);
    expect(isMemberApi("/api/e/abc/reply")).toBe(false);
    expect(isMemberApi("/api/uploads/sign")).toBe(false);
    expect(isMemberApi("/api/documents")).toBe(false);
  });

  it("checks Origin and Sec-Fetch-Site on changes", () => {
    expect(isMutatingMethod("POST")).toBe(true);
    expect(isMutatingMethod("GET")).toBe(false);
    expect(isOriginAllowed({ origin: "https://aangan.app", requestOrigin: "https://aangan.app" })).toBe(true);
    expect(isOriginAllowed({ origin: "https://evil.example", requestOrigin: "https://aangan.app" })).toBe(false);
    expect(isOriginAllowed({ origin: null, requestOrigin: "https://aangan.app" })).toBe(true);
    expect(
      isOriginAllowed({
        origin: "https://aangan.app",
        requestOrigin: "https://internal.vercel.app",
        appUrl: "https://aangan.app",
      }),
    ).toBe(true);
    expect(
      isOriginAllowed({
        origin: "https://aangan.app",
        requestOrigin: "https://aangan.app",
        secFetchSite: "cross-site",
      }),
    ).toBe(false);
  });

  it("re-checks stored file type, emptiness and size", () => {
    expect(() => assertStoredFileAllowed("document", "image/png", 1024)).not.toThrow();
    expect(() => assertStoredFileAllowed("document", "text/html", 1024)).toThrowError(
      expect.objectContaining({ status: 415, code: "unsupported_file_type" }),
    );
    expect(() => assertStoredFileAllowed("message", "audio/webm;codecs=opus", 1024)).not.toThrow();
    expect(() => assertStoredFileAllowed("message", "audio/webm", 0)).toThrowError(
      expect.objectContaining({ status: 422, code: "empty_file" }),
    );
    expect(() => assertStoredFileAllowed("voice", "audio/wav", 25 * 1024 * 1024)).toThrowError(
      expect.objectContaining({ status: 413, code: "file_too_large" }),
    );
  });
});

describe("request origin from headers", () => {
  it("uses the Host header so 127.0.0.1 and localhost both match", () => {
    const origin = requestOriginFromHeaders({ host: "127.0.0.1:3000", fallback: "http://localhost:3000" });
    expect(origin).toBe("http://127.0.0.1:3000");
    expect(
      isOriginAllowed({ origin: "http://127.0.0.1:3000", requestOrigin: origin }),
    ).toBe(true);
    expect(
      isOriginAllowed({ origin: "https://evil.example", requestOrigin: origin }),
    ).toBe(false);
  });

  it("honours the proxy headers Vercel sends", () => {
    expect(
      requestOriginFromHeaders({
        host: "internal:3000",
        forwardedHost: "aangan.vercel.app",
        forwardedProto: "https",
        fallback: "http://localhost:3000",
      }),
    ).toBe("https://aangan.vercel.app");
  });

  it("falls back to the request origin when there is no Host", () => {
    expect(requestOriginFromHeaders({ fallback: "https://aangan.example" })).toBe("https://aangan.example");
  });
});
