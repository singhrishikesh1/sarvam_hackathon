"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, FileText, Paperclip, Sparkles } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { AudioButton } from "@/components/AudioButton";
import { ElderLinkControls } from "@/components/ElderLinkControls";
import { Lamp } from "@/components/Lamp";
import { Recorder } from "@/components/Recorder";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { formatClock, formatDateTime, formatDay } from "@/lib/utils";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; detail: api.ElderDetail };

export default function ElderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const elderId = params.id;

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [clip, setClip] = useState<{ blob: Blob; url: string; duration: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendNote, setSendNote] = useState<string | null>(null);

  const [writeOpen, setWriteOpen] = useState(false);
  const [text, setText] = useState("");
  const [dictating, setDictating] = useState(false);
  const [dictateError, setDictateError] = useState<string | null>(null);
  const [sendingText, setSendingText] = useState(false);

  const [starters, setStarters] = useState<string[] | null>(null);
  const [startersBusy, setStartersBusy] = useState(false);
  const [starterError, setStarterError] = useState<string | null>(null);

  const [reminderBusy, setReminderBusy] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);

  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const clipUrlRef = useRef<string | null>(null);

  async function load(showLoading = true) {
    if (showLoading) setState({ status: "loading" });
    try {
      const detail = await api.getElder(elderId);
      setState({ status: "ready", detail });
    } catch (error) {
      if (error instanceof api.ApiError && error.code === "unauthorized") {
        router.replace("/login");
        return;
      }
      setState({ status: "error", message: error instanceof Error ? error.message : "This page couldn't load." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elderId]);

  useEffect(() => {
    return () => {
      if (clipUrlRef.current) URL.revokeObjectURL(clipUrlRef.current);
    };
  }, []);

  function clearClip() {
    if (clipUrlRef.current) URL.revokeObjectURL(clipUrlRef.current);
    clipUrlRef.current = null;
    setClip(null);
  }

  function onRecorded(blob: Blob, duration: number) {
    clearClip();
    const url = URL.createObjectURL(blob);
    clipUrlRef.current = url;
    setClip({ blob, url, duration });
    setSendError(null);
    setSendNote(null);
  }

  async function sendVoice() {
    if (!clip) return;
    setSending(true);
    setSendError(null);
    setSendNote(null);
    try {
      await api.sendMemberMessage(elderId, { kind: "voice", audioDuration: clip.duration, audioBlob: clip.blob });
      clearClip();
      setSendNote("Sent. It will be heard in their language.");
      await load(false);
    } catch (error) {
      if (error instanceof api.ApiError && error.code === "unauthorized") {
        router.replace("/login");
        return;
      }
      setSendError(error instanceof Error ? error.message : "The voice note couldn't be sent.");
    } finally {
      setSending(false);
    }
  }

  async function dictateNote(blob: Blob, duration: number) {
    setDictating(true);
    setDictateError(null);
    try {
      const result = await api.dictate(duration, blob);
      setText(result);
      setWriteOpen(true);
    } catch (error) {
      setDictateError(error instanceof Error ? error.message : "Dictate couldn't finish this note.");
    } finally {
      setDictating(false);
    }
  }

  async function sendText() {
    const clean = text.trim();
    if (!clean) {
      setDictateError("Write or dictate a note first.");
      return;
    }
    setSendingText(true);
    setDictateError(null);
    setSendNote(null);
    try {
      await api.sendMemberMessage(elderId, { kind: "text", text: clean });
      setText("");
      setWriteOpen(false);
      setSendNote("Sent. It will be heard in their language.");
      await load(false);
    } catch (error) {
      setDictateError(error instanceof Error ? error.message : "The note couldn't be sent.");
    } finally {
      setSendingText(false);
    }
  }

  async function loadStarters() {
    setStartersBusy(true);
    setStarterError(null);
    try {
      setStarters(await api.getStarters(elderId));
    } catch (error) {
      setStarterError(error instanceof Error ? error.message : "Aangan couldn't suggest a line right now.");
    } finally {
      setStartersBusy(false);
    }
  }

  function useStarter(line: string) {
    setText(line);
    setWriteOpen(true);
    setDictateError(null);
  }

  async function toggleReminder(reminder: api.Reminder) {
    setReminderBusy(reminder.id);
    setReminderError(null);
    try {
      const updated = await api.setReminderDone(reminder.id, !reminder.done);
      setState((current) =>
        current.status === "ready"
          ? {
              status: "ready",
              detail: {
                ...current.detail,
                reminders: current.detail.reminders.map((item) => (item.id === updated.id ? updated : item)),
              },
            }
          : current,
      );
    } catch (error) {
      setReminderError(error instanceof Error ? error.message : "That reminder couldn't be updated.");
    } finally {
      setReminderBusy(null);
    }
  }

  async function uploadPaper(file: File) {
    setDocBusy(true);
    setDocError(null);
    try {
      await api.uploadDocument({ elderId }, file);
      await load(false);
    } catch (error) {
      setDocError(error instanceof Error ? error.message : "That paper couldn't be read. Try a clearer photo.");
    } finally {
      setDocBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <AppShell>
        <div className="mt-16 flex items-center gap-3 text-muted" role="status">
          <Spinner /> Loading your lamp…
        </div>
      </AppShell>
    );
  }

  if (state.status === "error") {
    return (
      <AppShell>
        <div className="mt-12 max-w-lg" role="alert">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">We couldn&apos;t open this lamp.</h1>
          <p className="mt-3 text-base leading-relaxed text-danger">{state.message}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => load()} className={buttonClass({ variant: "primary", size: "md" })}>
              Try again
            </button>
            <Link href="/home" className={buttonClass({ variant: "secondary", size: "md" })}>
              Back to your people
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const { elder, lamp, messages, reminders, documents } = state.detail;
  const openReminders = reminders.filter((reminder) => !reminder.done);
  const doneReminders = reminders.filter((reminder) => reminder.done);

  return (
    <AppShell>
      <Link href="/home" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All your people
      </Link>

      {/* Lamp + identity */}
      <section className="mt-4 flex items-center gap-5 sm:gap-7">
        <Lamp state={lamp} name={elder.relationship} size="lg" />
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-5xl">
            {elder.relationship}
          </h1>
          <p className="mt-1 text-base text-muted">{elder.name}</p>
          <p className="mt-2 text-base font-medium text-ink">{lamp.text}</p>
        </div>
      </section>

      <ElderLinkControls elderId={elder.id} relationship={elder.relationship} />

      {/* Record: the one main action */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="record-heading">
        <h2 id="record-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Send a voice note
        </h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">
          {elder.relationship} hears it in {elder.languageCode === "hi-IN" ? "Hindi" : "their language"}, in your voice.
        </p>

        <div className="mt-7">
          {!clip ? (
            <Recorder
              maxSeconds={30}
              onComplete={onRecorded}
              disabled={sending}
              label={`Record a note for ${elder.relationship}`}
              size="xl"
            />
          ) : (
            <div className="mx-auto max-w-md">
              <div className="flex items-center gap-3 rounded-2xl bg-surface p-3">
                <audio controls src={clip.url} className="h-11 min-w-0 flex-1" aria-label="Preview your recording" />
                <span className="flex-none text-sm font-semibold tabular-nums text-muted">{formatClock(clip.duration)}</span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={clearClip} disabled={sending} className={buttonClass({ variant: "secondary", size: "lg" })}>
                  Record again
                </button>
                <button type="button" onClick={sendVoice} disabled={sending} className={buttonClass({ variant: "primary", size: "lg" })}>
                  {sending ? <Spinner className="border-ink/20 border-t-ink" /> : null}
                  {sending ? "Sending…" : `Send to ${elder.relationship}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {sendError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {sendError}
          </p>
        )}
        {sendNote && !sendError && (
          <p role="status" className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm font-medium text-success">
            {sendNote}
          </p>
        )}

        <div className="mt-6">
          <button
            type="button"
            onClick={() => setWriteOpen((value) => !value)}
            aria-expanded={writeOpen}
            className={buttonClass({ variant: "ghost", size: "sm" })}
          >
            {writeOpen ? "Hide writing pad" : "Type or dictate instead"}
          </button>
        </div>

        {writeOpen && (
          <div className="rise mt-4 rounded-2xl bg-surface p-4 sm:p-5">
            <label htmlFor="member-note" className="text-sm font-semibold text-ink">
              Your note
            </label>
            <textarea
              id="member-note"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Write it the way you would say it…"
              className="mt-2 w-full resize-y rounded-xl border border-line bg-white px-4 py-3 text-base leading-relaxed text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-muted">
              <span>You can edit a dictated note before sending.</span>
              <span className="tabular-nums">{text.length}/1000</span>
            </div>

            <div className="mt-5 border-t border-line pt-5">
              <p className="text-sm font-semibold text-ink">Dictate a note</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">Speak for up to 30 seconds. Aangan turns it into text above.</p>
              <div className="mt-4">
                <Recorder
                  maxSeconds={30}
                  onComplete={dictateNote}
                  disabled={dictating || sendingText}
                  label={dictating ? "Dictating…" : "Record a note to dictate"}
                  size="md"
                />
              </div>
              {dictating && (
                <p role="status" className="mt-2 flex items-center justify-center gap-2 text-sm text-muted">
                  <Spinner className="h-4 w-4" /> Turning speech into a written note…
                </p>
              )}
              {dictateError && (
                <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
                  {dictateError}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={sendText} disabled={sendingText || !text.trim()} className={buttonClass({ variant: "secondary", size: "md" })}>
                {sendingText ? <Spinner className="h-4 w-4" /> : null}
                {sendingText ? "Sending…" : "Send written note"}
              </button>
              <button type="button" onClick={() => setWriteOpen(false)} className={buttonClass({ variant: "ghost", size: "sm" })}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Starters */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="starters-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="starters-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
              Need a starting line?
            </h2>
            <p className="mt-1.5 text-base leading-relaxed text-muted">Three things you could say, from your last note and open reminders.</p>
          </div>
          <button type="button" onClick={loadStarters} disabled={startersBusy} className={buttonClass({ variant: "secondary", size: "sm" })}>
            {startersBusy ? <Spinner className="h-4 w-4" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
            {startersBusy ? "Thinking…" : starters ? "New lines" : "Suggest lines"}
          </button>
        </div>
        {starterError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {starterError}
          </p>
        )}
        {starters && (
          <ul className="mt-5 divide-y divide-line border-y border-line">
            {starters.map((line) => (
              <li key={line}>
                <button
                  type="button"
                  onClick={() => useStarter(line)}
                  className="flex min-h-14 w-full items-center justify-between gap-4 py-4 text-left text-base leading-relaxed text-ink transition-colors hover:text-muted"
                >
                  <span>{line}</span>
                  <span className="flex-none text-sm font-semibold text-muted">Use this</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Thread */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="thread-heading">
        <h2 id="thread-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Your conversation
        </h2>
        {messages.length === 0 ? (
          <p className="mt-4 max-w-lg text-base leading-relaxed text-muted">
            No notes yet. Record the first one above; it will light {elder.relationship}&apos;s lamp.
          </p>
        ) : (
          <ol className="mt-6 grid gap-8">
            {messages.map((message) => (
              <li key={message.id} className="rise">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-sm font-semibold text-ink">
                    {message.sender === "member" ? "You" : elder.relationship}
                  </span>
                  <span className="text-sm text-muted">
                    {message.sender === "member"
                      ? message.kind === "voice"
                        ? "Voice note"
                        : "Written note"
                      : "Reply"}
                  </span>
                  <span className="text-sm text-muted">{formatDateTime(message.createdAt)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-lg leading-relaxed text-ink">{message.text}</p>
                {message.otherText && message.otherText !== message.text && (
                  <p className="mt-2 text-base leading-relaxed text-muted" lang={elder.languageCode}>
                    {message.sender === "member" ? `${elder.relationship} hears: ` : `${elder.relationship} said: `}
                    {message.otherText}
                  </p>
                )}
                {message.summary && (
                  <p className="mt-3 border-l-2 border-marigold pl-3 text-base leading-relaxed text-muted">
                    In short: {message.summary}
                  </p>
                )}
                {message.sender === "member" && typeof message.callToday === "number" && (
                  <p className="mt-3 inline-flex items-center rounded-full bg-marigold-soft px-3 py-1 text-xs font-semibold text-ink">
                    Sarvam Prism · {Math.round(message.callToday * 100)}% call-today score
                  </p>
                )}
                {message.audioDuration && (
                  <div className="mt-3">
                    <AudioButton
                      durationSeconds={message.audioDuration}
                      src={message.audioUrl}
                      label={message.sender === "member" ? "Listen to what was sent" : `Listen to ${elder.relationship}'s reply`}
                      variant="default"
                    />
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Reminders */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="reminders-heading">
        <h2 id="reminders-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
          Reminders
        </h2>
        <p className="mt-1.5 text-base leading-relaxed text-muted">
          Small things {elder.relationship} mentioned. Tick them off when you&apos;ve asked.
        </p>
        {reminderError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {reminderError}
          </p>
        )}
        {reminders.length === 0 ? (
          <p className="mt-4 text-base text-muted">No reminders yet. They appear when {elder.relationship} mentions a doctor visit, medicine or a call.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {[...openReminders, ...doneReminders].map((reminder) => (
              <li key={reminder.id} className="flex items-start gap-4 py-4">
                <button
                  type="button"
                  onClick={() => toggleReminder(reminder)}
                  disabled={reminderBusy === reminder.id}
                  aria-label={reminder.done ? `Reopen reminder: ${reminder.text}` : `Mark done: ${reminder.text}`}
                  aria-pressed={reminder.done}
                  className={`mt-0.5 flex h-11 w-11 flex-none items-center justify-center rounded-full border transition-colors ${
                    reminder.done ? "border-ink bg-ink text-white" : "border-line bg-white text-transparent hover:border-ink"
                  }`}
                >
                  {reminderBusy === reminder.id ? <Spinner className="h-4 w-4" /> : <Check className="h-5 w-5" aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1 pt-1">
                  <p className={`text-base leading-snug ${reminder.done ? "text-muted line-through" : "font-medium text-ink"}`}>
                    {reminder.text}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {reminder.dueDate ? formatDay(reminder.dueDate) : "No date mentioned"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Papers */}
      <section className="mt-10 border-t border-line pt-8" aria-labelledby="papers-heading">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="papers-heading" className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
              Papers
            </h2>
            <p className="mt-1.5 max-w-lg text-base leading-relaxed text-muted">
              Send a photo of a letter or prescription. Aangan reads it, translates it and reads it aloud to {elder.relationship}.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void uploadPaper(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={docBusy}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            {docBusy ? <Spinner className="h-4 w-4" /> : <Paperclip className="h-4 w-4" aria-hidden="true" />}
            {docBusy ? "Reading the paper…" : "Add a paper"}
          </button>
        </div>
        {docError && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-relaxed text-danger">
            {docError}
          </p>
        )}
        {documents.length === 0 ? (
          <p className="mt-4 text-base text-muted">No papers yet.</p>
        ) : (
          <div className="mt-6 grid gap-8">
            {documents.map((document) => (
              <article key={document.id} className="border-l-2 border-line pl-4 sm:pl-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                    <FileText className="h-5 w-5 text-muted" aria-hidden="true" /> {document.title}
                  </h3>
                  <span className="text-sm text-muted">{formatDateTime(document.createdAt)}</span>
                </div>
                <div className="mt-3">
                  <AudioButton durationSeconds={document.audioDuration} src={document.audioUrl} label="Listen to the paper" variant="default" />
                </div>
                <p className="mt-4 whitespace-pre-wrap text-base leading-relaxed text-ink">{document.translatedText}</p>
                <details className="mt-3">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-muted hover:text-ink">
                    Show original text
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{document.originalText}</p>
                </details>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  This is only a read-aloud. It is not medical advice. Check with a doctor or pharmacist before changing any medicine.
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

    </AppShell>
  );
}
