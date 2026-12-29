/** Pure request rules shared by middleware and tests (no Node-only imports). */

export const MEMBER_API_PREFIXES = [
  "/api/profile",
  "/api/account",
  "/api/elders",
  "/api/messages",
  "/api/reminders",
  "/api/starters",
  "/api/dictate",
  "/api/voice",
  "/api/auth/sign-out",
];

/** The root path is the entry point: it always resolves to /login or /home. */
export function isEntryPage(pathname: string): boolean {
  return pathname === "/";
}

export function isProtectedPage(pathname: string): boolean {
  return (
    pathname === "/home" ||
    pathname === "/elder" ||
    pathname.startsWith("/elder/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/")
  );
}

export function isMemberApi(pathname: string): boolean {
  return MEMBER_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isMutatingMethod(method: string): boolean {
  return ["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase());
}

function normalizedOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Browser changes must come from this site. A missing Origin is allowed for
 * non-browser clients (curl, server-to-server); a present Origin must match.
 * Sec-Fetch-Site: cross-site is always rejected.
 */
export function isOriginAllowed(input: {
  origin: string | null;
  requestOrigin: string;
  appUrl?: string | null;
  secFetchSite?: string | null;
}): boolean {
  if (input.secFetchSite && input.secFetchSite.toLowerCase() === "cross-site") return false;
  if (!input.origin) return true;
  const origin = normalizedOrigin(input.origin);
  if (!origin) return false;
  const allowed = new Set<string>();
  const requestOrigin = normalizedOrigin(input.requestOrigin);
  if (requestOrigin) allowed.add(requestOrigin);
  if (input.appUrl) {
    const appOrigin = normalizedOrigin(input.appUrl);
    if (appOrigin) allowed.add(appOrigin);
  }
  return allowed.has(origin);
}

/**
 * The origin the browser actually sent the request to. Next's request.nextUrl
 * keeps the server's configured hostname (localhost) even when the site was
 * opened as 127.0.0.1, so the Host header is the reliable source.
 */
export function requestOriginFromHeaders(input: {
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
  fallback: string;
}): string {
  const host = (input.forwardedHost || input.host || "").split(",")[0].trim();
  if (!host) return input.fallback;
  const proto =
    (input.forwardedProto || "").split(",")[0].trim() ||
    new URL(input.fallback).protocol.replace(":", "") ||
    "https";
  return `${proto}://${host}`;
}
