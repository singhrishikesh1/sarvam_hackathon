"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Recorder } from "@/components/Recorder";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { LANGUAGES, type LanguageCode } from "@/lib/languages";
import { formatClock } from "@/lib/utils";

const CONSENT_TEXT =
  "I confirm this is my own voice. I consent to Aangan using it to read my messages to my family. I can delete it at any time.";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; profile: api.Profile; voice: api.VoiceProfile; consent: api.ConsentState };

export default function SettingsPage() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [languageCode, setLanguageCode] = useState<LanguageCode>("en-IN");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);

  const [consentChecked, setConsentChecked] = useState(false);
  const [voiceClip, setVoiceClip] = useState<number | null>(null);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [confirmVoiceDelete, setConfirmVoiceDelete] = useState(false);

  const [confirmAccountDelete, setConfirmAccountDelete] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  async function load() {
    setState({ status: "loading" });
    try {
      const [profile, voice, consent] = await Promise.all([
        api.getProfile(),
        api.getVoice(),
        api.getMemberConsent(),
      ]);
      setLanguageCode(profile.languageCode);
      setState({ status: "ready", profile, voice, consent });
    } catch (error) {
      if (error instanceof api.ApiError && error.code === "unauthorized") {
        router.replace("/login");
        return;
      }
      setState({ status: "error", message: error instanceof Error ? error.message : "Settings couldn't load." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveLanguage(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveNote(null);
    try {
      const profile = await api.updateProfile({ languageCode });
      setState((current) => (current.status === "ready" ? { status: "ready", profile, voice: current.voice, consent: current.consent } : current));
      setSaveNote("Saved. New replies will come to you in this language.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Your language couldn't be saved.");
    } finally {
      setSaving(false);
    }
  }

  function onVoiceRecorded(blob: Blob, duration: number) {
    setVoiceError(null);
    setVoiceNote(null);
    if (duration < 5) {
      setVoiceClip(null);
      setVoiceBlob(null);
      setVoiceError("That was too short. Record at least 5 seconds; 10 to 15 seconds is best.");
      return;
    }
    setVoiceClip(duration);
    setVoiceBlob(blob);
  }

  async function createVoice() {
    if (voiceClip === null) {
      setVoiceError("Record the consent sentence first.");
      return;
    }
    setVoiceBusy(true);
    setVoiceError(null);
    setVoiceNote(null);
    try {
      const voice = await api.createVoice({ consentAccepted: consentChecked, audioDuration: voiceClip, audioBlob: voiceBlob ?? undefined });
      setState((current) => (current.status === "ready" ? { ...current, voice } : current));
      setConsentChecked(false);
      setVoiceClip(null);
      setVoiceBlob(null);
      setVoiceNote("Your cloned voice is ready. New notes will be read in your voice.");
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : "Your voice couldn't be created.");
    } finally {
      setVoiceBusy(false);
    }
  }

  async function removeVoice() {
    setVoiceBusy(true);
    setVoiceError(null);
    setVoiceNote(null);
    try {
      const voice = await api.deleteVoice();
      setState((current) => (current.status === "ready" ? { ...current, voice } : current));
      setConfirmVoiceDelete(false);
      setVoiceNote("Your cloned voice has been deleted.");
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : "Your voice couldn't be deleted.");
    } finally {
      setVoiceBusy(false);
    }
  }

  async function removeAccount() {
    setAccountBusy(true);
    setAccountError(null);
    try {
      await api.deleteAccount();
      router.replace("/");
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : "Your account couldn't be deleted.");
      setAccountBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <AppShell>
        <div className="mt-16 flex items-center gap-3 text-muted" role="status">
          <Spinner /> Loading settings…
        </div>
      </AppShell>
    );
  }

  if (state.status === "error") {
    return (
      <AppShell>
        <div className="mt-12 max-w-lg" role="alert">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">Settings couldn&apos;t load.</h1>
          <p className="mt-3 text-base text-danger">{state.message}</p>
          <button type="button" onClick={load} className={buttonClass({ variant: "primary", size: "md", className: "mt-6" })}>
            Try again
          </button>
        </div>
      </AppShell>
    );
  }

  const { profile, voice } = state;

  return (
    <AppShell>
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Settings</p>
      <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">Your language, your voice.</h1>
      <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">
        Signed in as {profile.email}. These are your defaults; each parent keeps their own language.
      </p>

      {/* Language: the one main action on this screen */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="language-heading">
        <h2 id="language-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Language
        </h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">Replies from your parents are translated into this language.</p>
        <form onSubmit={saveLanguage} className="mt-5 max-w-md">
          <label htmlFor="settings-language" className="text-sm font-semibold text-ink">
            Your language
          </label>
          <select
            id="settings-language"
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
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving} className={buttonClass({ variant: "primary", size: "md" })}>
              {saving ? <Spinner className="border-ink/20 border-t-ink" /> : null}
              {saving ? "Saving…" : "Save language"}
            </button>
            {saveNote && <span role="status" className="text-sm font-medium text-success">{saveNote}</span>}
          </div>
          {saveError && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
              {saveError}
            </p>
          )}
        </form>
      </section>

      {/* Member consent */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="member-consent-heading">
        <h2 id="member-consent-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Member consent
        </h2>
        <p className="mt-1.5 max-w-xl text-base leading-relaxed text-muted">
          What you agree to when you store notes, papers and reminders in Aangan.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <span
            className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${
              state.consent.granted ? "bg-surface text-success" : "bg-marigold-soft text-ink"
            }`}
          >
            {state.consent.granted ? "Consent given" : "Consent not given yet"}
          </span>
          <Link
            href="/settings/consent"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
          >
            {state.consent.granted ? "Read it again" : "Read and give consent"}
          </Link>
        </div>
      </section>

      {/* Voice */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="voice-heading">
        <h2 id="voice-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          My voice
        </h2>
        <p className="mt-1.5 max-w-xl text-base leading-relaxed text-muted">
          Optional. With your consent, your parents hear your notes in your own voice, even in their language. Delete it whenever you like.
        </p>

        {voice.status === "ready" ? (
          <div className="mt-6 max-w-xl rounded-2xl bg-surface p-5">
            <p className="text-base font-semibold text-ink">Your cloned voice is ready.</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">Created {voice.createdAt ? new Date(voice.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "just now"}.</p>
            {!confirmVoiceDelete ? (
              <button type="button" onClick={() => setConfirmVoiceDelete(true)} className={buttonClass({ variant: "danger", size: "sm", className: "mt-4" })}>
                Delete my voice
              </button>
            ) : (
              <div className="mt-4 rounded-xl border border-danger/20 bg-white p-4">
                <p className="text-sm leading-relaxed text-ink">Delete your cloned voice? New notes will use Aangan&apos;s voice instead.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={removeVoice} disabled={voiceBusy} className={buttonClass({ variant: "danger", size: "sm" })}>
                    {voiceBusy ? <Spinner className="h-4 w-4" /> : null}
                    {voiceBusy ? "Deleting…" : "Yes, delete my voice"}
                  </button>
                  <button type="button" onClick={() => setConfirmVoiceDelete(false)} disabled={voiceBusy} className={buttonClass({ variant: "secondary", size: "sm" })}>
                    Keep my voice
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 max-w-xl">
            <div className="rounded-2xl bg-surface p-5">
              <p className="text-sm font-semibold text-ink">Read this aloud, once</p>
              <p className="mt-2 text-base leading-relaxed text-ink">“{CONSENT_TEXT}”</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">Record 5 to 15 seconds in a quiet room. 10 to 15 seconds is best.</p>
            </div>

            <div className="mt-5">
              <Recorder
                maxSeconds={15}
                onComplete={onVoiceRecorded}
                disabled={voiceBusy}
                label="Record the consent sentence"
                size="lg"
              />
            </div>

            {voiceClip !== null && (
              <p role="status" className="mt-4 text-center text-sm font-medium text-success">
                Voice sample recorded · {formatClock(voiceClip)}. Tick the box and create your voice.
              </p>
            )}

            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(event) => setConsentChecked(event.target.checked)}
                disabled={voiceBusy}
                className="mt-1 h-5 w-5 flex-none accent-[#F2A93B]"
              />
              <span className="text-sm leading-relaxed text-ink">
                I confirm this is my own voice, I recorded the consent sentence, and Aangan may use this voice only to read my messages to my family.
              </span>
            </label>

            <button
              type="button"
              onClick={createVoice}
              disabled={voiceBusy || voiceClip === null || !consentChecked}
              className={buttonClass({ variant: "secondary", size: "md", className: "mt-5" })}
            >
              {voiceBusy ? <Spinner className="h-4 w-4" /> : null}
              {voiceBusy ? "Creating your voice…" : "Create my voice"}
            </button>
          </div>
        )}

        {voiceError && (
          <p role="alert" className="mt-4 max-w-xl rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {voiceError}
          </p>
        )}
        {voiceNote && (
          <p role="status" className="mt-4 max-w-xl rounded-xl bg-surface px-4 py-3 text-sm font-medium text-success">
            {voiceNote}
          </p>
        )}
      </section>

      {/* Delete account */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Delete account
        </h2>
        <p className="mt-1.5 max-w-xl text-base leading-relaxed text-muted">
          This removes your profile, every lamp, all notes and reminders, papers and your cloned voice.
        </p>
        {!confirmAccountDelete ? (
          <button type="button" onClick={() => setConfirmAccountDelete(true)} className={buttonClass({ variant: "ghost", size: "sm", className: "mt-4 px-0 text-danger hover:bg-transparent hover:text-danger" })}>
            Delete my account…
          </button>
        ) : (
          <div className="mt-4 max-w-xl rounded-2xl border border-danger/20 p-5">
            <p className="text-base font-medium text-ink">Delete your account and everything in it? This cannot be undone.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={removeAccount} disabled={accountBusy} className={buttonClass({ variant: "danger", size: "md" })}>
                {accountBusy ? <Spinner className="h-4 w-4" /> : null}
                {accountBusy ? "Deleting everything…" : "Yes, delete my account"}
              </button>
              <button type="button" onClick={() => setConfirmAccountDelete(false)} disabled={accountBusy} className={buttonClass({ variant: "secondary", size: "md" })}>
                Keep my account
              </button>
            </div>
            {accountError && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
                {accountError}
              </p>
            )}
          </div>
        )}
      </section>
    </AppShell>
  );
}
