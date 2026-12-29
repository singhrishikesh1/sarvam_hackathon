"use client";

import { Check, Copy, Link2, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";

import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";

export function ElderLinkControls({
  elderId,
  relationship,
}: {
  elderId: string;
  relationship: string;
}) {
  const [busy, setBusy] = useState<"regenerate" | "revoke" | null>(null);
  const [link, setLink] = useState<api.ElderLinkResult | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function regenerate() {
    setBusy("regenerate");
    setError(null);
    setCopied(false);
    try {
      const result = await api.regenerateElderLink(elderId);
      setLink(result);
      setRevoked(false);
    } catch (regenerateError) {
      setError(regenerateError instanceof Error ? regenerateError.message : "A new link couldn't be created.");
    } finally {
      setBusy(null);
    }
  }

  async function revoke() {
    setBusy("revoke");
    setError(null);
    setCopied(false);
    try {
      await api.revokeElderLink(elderId);
      setLink(null);
      setRevoked(true);
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "The link couldn't be revoked.");
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setError("Couldn't copy automatically. Press and hold the link to copy it.");
    }
  }

  return (
    <section className="mt-8 border-t border-line pt-6" aria-labelledby="private-link-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h2 id="private-link-heading" className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
            <Link2 className="h-5 w-5 text-muted" aria-hidden="true" /> {relationship}&apos;s private link
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            One link opens one thread. It expires after 30 days. Regenerating or revoking it stops the old link immediately.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={regenerate}
            disabled={busy !== null}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            {busy === "regenerate" ? null : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            {busy === "regenerate" ? "Creating…" : link ? "Regenerate again" : "Regenerate link"}
          </button>
          <button
            type="button"
            onClick={revoke}
            disabled={busy !== null}
            className={buttonClass({ variant: "ghost", size: "sm", className: "text-danger hover:text-danger" })}
          >
            <ShieldOff className="h-4 w-4" aria-hidden="true" />
            {busy === "revoke" ? "Revoking…" : "Revoke link"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
          {error}
        </p>
      )}

      {link && (
        <div className="mt-4 rounded-2xl bg-surface p-4">
          <p className="text-sm font-semibold text-ink">New link — shown only now</p>
          <p className="mt-2 break-all text-sm leading-relaxed text-ink">{link.url}</p>
          <p className="mt-1 text-xs text-muted">
            Expires {new Date(link.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
          </p>
          <button type="button" onClick={copy} className={buttonClass({ variant: "secondary", size: "sm", className: "mt-3" })}>
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}

      {revoked && !link && (
        <p role="status" className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm leading-relaxed text-ink">
          The link is revoked. No one can open {relationship}&apos;s page until you regenerate it.
        </p>
      )}
    </section>
  );
}
