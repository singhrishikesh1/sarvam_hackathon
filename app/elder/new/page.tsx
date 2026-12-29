"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";

export default function NewElderPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [languageCode, setLanguageCode] = useState<LanguageCode>("hi-IN");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getProfile()
      .then((profile) => {
        if (active) setLanguageCode(profile.languageCode);
      })
      .catch((profileError) => {
        if (profileError instanceof api.ApiError && profileError.code === "unauthorized") {
          router.replace("/login");
        }
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!consent) {
      setError("Please confirm that your parent is happy to receive these notes.");
      return;
    }
    setBusy(true);
    try {
      const created = await api.createElder({ name, relationship, languageCode });
      router.replace(`/elder/${created.elder.id}`);
    } catch (createError) {
      if (createError instanceof api.ApiError && createError.code === "unauthorized") {
        router.replace("/login");
        return;
      }
      setError(createError instanceof Error ? createError.message : "Your parent couldn't be added. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <Link href="/home" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to your people
      </Link>

      <div className="mt-4 max-w-xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">A new lamp</p>
        <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">Add a parent</h1>
        <p className="mt-3 text-base leading-relaxed text-muted">
          Aangan creates one private link for them. They never need an account or a password.
        </p>
      </div>

      <form onSubmit={submit} className="mt-10 grid max-w-xl gap-6" noValidate>
        <div>
          <label htmlFor="parent-name" className="text-sm font-semibold text-ink">
            Their name
          </label>
          <input
            id="parent-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            placeholder="Sunita Sharma"
            className="mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="parent-relationship" className="text-sm font-semibold text-ink">
            What you call them
          </label>
          <input
            id="parent-relationship"
            value={relationship}
            onChange={(event) => setRelationship(event.target.value)}
            autoComplete="off"
            placeholder="Maa, Papa, Amma…"
            className="mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {["Maa", "Papa", "Amma", "Appa", "Aaji", "Dadi"].map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setRelationship(idea)}
                className="min-h-11 rounded-full border border-line px-4 text-sm font-medium text-muted transition-colors hover:border-ink/30 hover:text-ink"
              >
                {idea}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="parent-language" className="text-sm font-semibold text-ink">
            Language they love
          </label>
          <select
            id="parent-language"
            value={languageCode}
            onChange={(event) => setLanguageCode(event.target.value as LanguageCode)}
            className="mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink focus:border-ink focus:outline-none"
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.nativeName} — {language.englishName}
              </option>
            ))}
          </select>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Everything you send is translated and spoken in this language.
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface p-4">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 h-5 w-5 flex-none accent-[#F2A93B]"
          />
          <span className="text-sm leading-relaxed text-ink">
            <span className="font-semibold">Consent note.</span> I&apos;ll only send notes my parent is happy to receive. The private link is theirs; anyone they share it with can listen and reply.
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {error}
          </p>
        )}

        <div>
          <button type="submit" disabled={busy} className={buttonClass({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}>
            {busy ? <Spinner className="border-ink/20 border-t-ink" /> : null}
            {busy ? "Creating their lamp…" : `Create ${relationship.trim() || "their"}’s lamp`}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
