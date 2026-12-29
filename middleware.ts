import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  isEntryPage,
  isMemberApi,
  isMutatingMethod,
  isOriginAllowed,
  isProtectedPage,
  requestOriginFromHeaders,
} from "@/lib/security/rules";

/**
 * Server-side gate for member pages and member APIs, plus a same-origin check
 * for every mutating API request. Elder-link APIs (/api/e/*) and mixed routes
 * (/api/uploads/sign, /api/documents) enforce their own token checks.
 */
export async function middleware(request: NextRequest) {
  const { pathname, search, origin } = request.nextUrl;
  const method = request.method.toUpperCase();
  const isApi = pathname.startsWith("/api/");

  if (isApi && isMutatingMethod(method)) {
    const allowed = isOriginAllowed({
      origin: request.headers.get("origin"),
      requestOrigin: requestOriginFromHeaders({
        host: request.headers.get("host"),
        forwardedHost: request.headers.get("x-forwarded-host"),
        forwardedProto: request.headers.get("x-forwarded-proto"),
        fallback: origin,
      }),
      appUrl: process.env.NEXT_PUBLIC_APP_URL,
      secFetchSite: request.headers.get("sec-fetch-site"),
    });
    if (!allowed) {
      return NextResponse.json(
        {
          error: {
            code: "origin_mismatch",
            message: "This change must come from the Aangan site.",
          },
        },
        { status: 403 },
      );
    }
  }

  const rootPage = isEntryPage(pathname);
  const loginPage = pathname === "/login";
  // "/" is the entry point: it always resolves to /login or /home.
  const needsAuth = rootPage || isProtectedPage(pathname) || isMemberApi(pathname) || loginPage;
  if (!needsAuth) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const unauthenticated = () => {
    if (isApi) {
      return NextResponse.json(
        { error: { code: "unauthorized", message: "Please sign in first." } },
        { status: 401 },
      );
    }
    if (loginPage) return NextResponse.next();
    if (rootPage) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      return NextResponse.redirect(loginUrl);
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return NextResponse.redirect(loginUrl);
  };

  if (!url || !anonKey) return unauthenticated();

  let response = NextResponse.next({ request });
  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    // A missing cookie is a normal signed-out state. Any other auth error means
    // Supabase could not be reached or answered incorrectly; surface it as 503.
    if (authError && authError.name !== "AuthSessionMissingError") throw authError;

    if (!user) return unauthenticated();

    if (loginPage || rootPage) {
      const home = request.nextUrl.clone();
      home.pathname = "/home";
      home.search = "";
      return NextResponse.redirect(home);
    }
    return response;
  } catch {
    if (isApi) {
      return NextResponse.json(
        {
          error: {
            code: "supabase_unreachable",
            message: "We couldn't check your session with Supabase. Check your connection and try again.",
          },
        },
        { status: 503 },
      );
    }
    if (loginPage) return NextResponse.next();
    return unauthenticated();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|fonts/).*)"],
};
