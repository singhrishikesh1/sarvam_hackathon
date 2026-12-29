"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { CONSENT_VERSION, MEMBER_CONSENT_TEXT } from "@/lib/consent";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; consent: api.ConsentState };

export default function MemberConsentPage() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getMemberConsent()
      .then((consent) => {
        if (active) setState({ status: "ready", consent });
      })
      .catch((loadError) => {
        if (loadError instanceof api.ApiError && loadError.code === "unauthorized") {
          router.replace("/login?next=/settings/consent");
          return;
        }
        if (active) {
          setState({ status: "error", message: loadError instanceof Error ? loadError.message : "Consent couldn't load." });
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      const consent = await api.acceptMemberConsent(CONSENT_VERSION);
      setState({ status: "ready", consent });
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "Your consent couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <AppShell>
        <div className="mt-16 flex items-center gap-3 text-muted" role="status">
          <Spinner /> Loading your consent…
        </div>
      </AppShell>
    );
  }
  if (state.status === "error") {
    return (
      <AppShell>
        <div className="mt-12 max-w-lg" role="alert">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">Consent couldn&apos;t load.</h1>
          <p className="mt-3 text-base text-danger">{state.message}</p>
          <button type="button" onClick={() => router.refresh()} className={buttonClass({ variant: "primary", size: "md", className: "mt-6" })}>
            Try again
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Member consent</p>
      <h1 className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">
        What you agree to when you use Aangan.
      </h1>
      <p className="mt-4 max-w-2xl text-xl leading-relaxed text-ink">{MEMBER_CONSENT_TEXT}</p>

      {state.consent.granted ? (
        <div className="mt-8 max-w-xl rounded-2xl bg-surface p-5" role="status">
          <p className="text-base font-semibold text-success">You have given this consent.</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Version {state.consent.version}
            {state.consent.grantedAt
              ? ` · ${new Date(state.consent.grantedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
              : ""}
          </p>
          <Link href="/settings" className={buttonClass({ variant: "secondary", size: "md", className: "mt-4" })}>
            Back to settings
          </Link>
        </div>
      ) : (
        <div className="mt-8 max-w-xl">
          {error && (
            <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
              {error}
            </p>
          )}
          <button type="button" onClick={accept} disabled={busy} className={buttonClass({ variant: "primary", size: "lg" })}>
            {busy ? <Spinner className="border-ink/20 border-t-ink" /> : null}
            {busy ? "Saving…" : "I understand and consent"}
          </button>
          <p className="mt-3 text-sm leading-relaxed text-muted">Version {CONSENT_VERSION}</p>
        </div>
      )}
    </AppShell>
  );
}
