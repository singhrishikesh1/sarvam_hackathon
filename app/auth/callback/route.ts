import { NextResponse } from "next/server";

import { logWarn } from "@/lib/server/log";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextParam = url.searchParams.get("next") ?? "/home";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/home";

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      logWarn("auth", "code exchange failed", { message: error.message.slice(0, 200) });
      return NextResponse.redirect(new URL("/login?error=auth", url.origin));
    }
  } catch (error) {
    logWarn("auth", "callback failed", {
      message: error instanceof Error ? error.message.slice(0, 200) : undefined,
    });
    return NextResponse.redirect(new URL("/login?error=auth", url.origin));
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
