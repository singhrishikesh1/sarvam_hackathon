"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Wordmark } from "@/components/Brand";
import { SiteFooter } from "@/components/SiteFooter";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";

const SESSION_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new api.ApiError("Checking your session took too long. Check your connection and try again.", "session_timeout"));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionCheckId, setSessionCheckId] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "auth") {
      setError("That sign-in link didn't work. Request a new one.");
    }
  }, []);

  // The form is visible immediately. This check only redirects an already
  // signed-in visitor; it never blocks the page with a spinner.
  useEffect(() => {
    let active = true;
    setSessionError(null);

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      setSessionError(
        "Sign-in isn't configured in this build. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart the dev server.",
      );
      return () => {
        active = false;
      };
    }

    withTimeout(api.getProfile(), SESSION_TIMEOUT_MS)
      .then(() => {
        if (active) router.replace("/home");
      })
      .catch((checkError) => {
        if (!active) return;
        if (checkError instanceof api.ApiError && checkError.code === "unauthorized") return;
        setSessionError(
          checkError instanceof Error
            ? checkError.message
            : "We couldn't check your session. Check your connection and try again.",
        );
      });

    return () => {
      active = false;
    };
  }, [router, sessionCheckId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const nextPath = new URLSearchParams(window.location.search).get("next") ?? undefined;
      const profile = await api.signIn(email, nextPath);
      if (profile.id === api.PENDING_PROFILE_ID) {
        setSent(true);
        return;
      }
      router.replace("/home");
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="mx-auto w-full max-w-3xl px-5 py-3">
        <Wordmark />
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-12 pt-10">
        {sent ? (
          <>
            <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">Check your email</h1>
            <p className="mt-3 text-base leading-relaxed text-muted">
              We sent a sign-in link to <strong className="font-semibold text-ink">{email}</strong>. Open it on this device to reach your Aangan.
            </p>
            <button
              type="button"
              onClick={() => {
                setSent(false);
                setError(null);
              }}
              className={buttonClass({ variant: "secondary", size: "lg", className: "mt-8 w-full" })}
            >
              Use a different email
            </button>
            <Link href="/welcome" className="mt-8 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-muted hover:text-ink">
              How Aangan works
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">Sign in</h1>
            <p className="mt-3 text-base leading-relaxed text-muted">
              Enter your email and we&apos;ll send you a sign-in link. No password to remember.
            </p>

            {sessionError && (
              <div role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
                <p>{sessionError}</p>
                <button
                  type="button"
                  onClick={() => setSessionCheckId((value) => value + 1)}
                  className={buttonClass({ variant: "secondary", size: "sm", className: "mt-3" })}
                >
                  Retry session check
                </button>
              </div>
            )}

            <form onSubmit={submit} className="mt-8 grid gap-5" noValidate>
              <div>
                <label htmlFor="login-email" className="text-sm font-semibold text-ink">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : undefined}
                  className="mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
                />
              </div>
              {error && (
                <p id="login-error" role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy} className={buttonClass({ variant: "primary", size: "lg", className: "w-full" })}>
                {busy ? <Spinner className="border-ink/20 border-t-ink" /> : null}
                {busy ? "Sending your link…" : "Continue with email"}
              </button>
            </form>
            <p className="mt-4 text-center text-sm text-muted">
              Open the link on this device. No password needed. New to Aangan? The same link creates your account.
            </p>
            <Link href="/welcome" className="mt-8 inline-flex min-h-11 items-center justify-center text-sm font-semibold text-muted hover:text-ink">
              How Aangan works
            </Link>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
