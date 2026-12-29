import { createHash, randomBytes } from "node:crypto";

import { getTokenPepper } from "@/lib/server/env";

/** 32 random bytes -> 43 URL-safe characters. */
export function generateElderToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Store only this hash. The token itself is never written to the database. */
export function hashElderToken(token: string): string {
  return createHash("sha256").update(`${token}:${getTokenPepper()}`).digest("hex");
}
