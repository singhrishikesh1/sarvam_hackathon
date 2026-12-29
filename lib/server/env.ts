import { AppError } from "@/lib/server/api";

const trimSlash = (value: string) => value.replace(/\/+$/, "");

export function getAppUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return trimSlash(explicit);
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export function getStorageBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || "aangan";
}

export function getSupabasePublicConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url: trimSlash(url), anonKey };
}

export function hasSupabaseAdmin(): boolean {
  return Boolean(
    getSupabasePublicConfig() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

export function requireSupabaseAdminConfig(): { url: string; serviceKey: string } {
  const config = getSupabasePublicConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!config || !serviceKey) {
    throw new AppError(
      "Supabase isn't configured on the server. Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.",
      { status: 503, code: "supabase_not_configured" },
    );
  }
  return { url: config.url, serviceKey };
}

export function requireSupabasePublicConfig(): { url: string; anonKey: string } {
  const config = getSupabasePublicConfig();
  if (!config) {
    throw new AppError(
      "Supabase isn't configured on the server. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      { status: 503, code: "supabase_not_configured" },
    );
  }
  return config;
}

export function getSarvamApiKey(): string {
  const key = process.env.SARVAM_API_KEY?.trim();
  if (!key) {
    throw new AppError(
      "Sarvam isn't configured on the server. Add SARVAM_API_KEY.",
      { status: 503, code: "sarvam_not_configured" },
    );
  }
  return key;
}

export function getElderLinkTtlDays(): number {
  const value = Number(process.env.ELDER_LINK_TTL_DAYS || "30");
  return Number.isFinite(value) && value > 0 ? value : 30;
}

export function getTokenPepper(): string {
  const value =
    process.env.AANGAN_SECRET?.trim() ||
    process.env.ELDER_TOKEN_PEPPER?.trim() ||
    "aangan-local-development-pepper";
  if (!process.env.AANGAN_SECRET?.trim() && !process.env.ELDER_TOKEN_PEPPER?.trim()) {
    console.warn("[security] AANGAN_SECRET is not set; using the development token pepper.");
  }
  return value;
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
