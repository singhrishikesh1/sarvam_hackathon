"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Wordmark } from "@/components/Brand";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { CONSENT_VERSION, ELDER_CONSENT_TEXT } from "@/lib/consent";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; view: api.ElderPublicView };

export default function ElderConsentPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getElderByToken(token)
      .then((view) => {
        if (!active) return;
        if (view.consentGranted) {
          router.replace(`/e/${token}`);
          return;
        }
        setState({ status: "ready", view });
      })
      .catch((loadError) => {
        if (active) {
          setState({
            status: "error",
            message: loadError instanceof Error ? loadError.message : "This link has expired.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [router, token]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api.acceptElderConsent(token, CONSENT_VERSION);
      router.replace(`/e/${token}`);
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "Your consent couldn't be saved. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="mx-auto w-full max-w-2xl px-5 py-3">
        <Wordmark />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-8 sm:pt-12">
        {state.status === "loading" && (
          <div className="flex items-center gap-3 text-lg text-muted" role="status">
            <Spinner /> Opening your page…
          </div>
        )}
        {state.status === "error" && (
          <>
            <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">
              This link has expired.
            </h1>
            <p className="mt-4 text-xl leading-relaxed text-muted">{state.message}</p>
          </>
        )}
        {state.status === "ready" && (
          <>
            <p className="text-lg font-semibold text-muted">Before you listen</p>
            <h1 className="mt-2 font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl">
              A message from {state.view.member.name}.
            </h1>
            <p className="mt-5 text-xl leading-relaxed text-muted">
              This private page is for {state.view.elder.relationship}. Please read this once.
            </p>
            <p className="mt-8 rounded-2xl bg-surface p-6 text-xl leading-relaxed text-ink">
              {ELDER_CONSENT_TEXT}
            </p>
            {error && (
              <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-base leading-relaxed text-danger">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={accept}
              disabled={busy}
              className={buttonClass({ variant: "primary", size: "xl", className: "mt-8 w-full" })}
            >
              {busy ? <Spinner className="border-ink/20 border-t-ink" /> : null}
              {busy ? "Saving your consent…" : "I understand and consent"}
            </button>
            <p className="mt-4 text-base leading-relaxed text-muted">
              Without consent, no messages are shown and no reply can be recorded.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex min-h-11 items-center text-base font-semibold text-muted hover:text-ink"
            >
              Not now
            </Link>
          </>
        )}
      </main>
    </div>
  );
}
