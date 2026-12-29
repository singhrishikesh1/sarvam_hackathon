"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FileText, Paperclip, RotateCcw, Send } from "lucide-react";

import { AudioButton } from "@/components/AudioButton";
import { Wordmark } from "@/components/Brand";
import { Recorder } from "@/components/Recorder";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";
import { firstName, formatClock, formatDateTime } from "@/lib/utils";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; view: api.ElderPublicView };

export default function ElderLinkPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [replyOpen, setReplyOpen] = useState(false);
  const [clip, setClip] = useState<{ blob: Blob; url: string; duration: number } | null>(null);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySent, setReplySent] = useState(false);

  const [paperBusy, setPaperBusy] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [paper, setPaper] = useState<api.DocumentResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const clipUrlRef = useRef<string | null>(null);

  function applyView(view: api.ElderPublicView) {
    if (!view.consentGranted) {
      router.replace(`/e/${token}/consent`);
      return;
    }
    setState({ status: "ready", view });
  }

  async function load() {
    setState({ status: "loading" });
    try {
      applyView(await api.getElderByToken(token));
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : "This link has expired." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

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
    setReplyError(null);
    setReplySent(false);
  }

  async function sendReply() {
    if (!clip) return;
    setReplyBusy(true);
    setReplyError(null);
    try {
      await api.sendElderReply(token, clip.blob, clip.duration);
      clearClip();
      setReplyOpen(false);
      setReplySent(true);
      applyView(await api.getElderByToken(token));
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : "Your reply couldn't be sent. Please try again.");
    } finally {
      setReplyBusy(false);
    }
  }

  async function uploadPaper(file: File) {
    setPaperBusy(true);
    setPaperError(null);
    try {
      const result = await api.uploadDocument({ token }, file);
      setPaper(result);
      applyView(await api.getElderByToken(token));
    } catch (error) {
      setPaperError(error instanceof Error ? error.message : "That paper couldn't be read. Try a clearer photo.");
    } finally {
      setPaperBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <div className="flex min-h-screen flex-col bg-white">
        <header className="mx-auto w-full max-w-2xl px-5 py-3">
          <Wordmark />
        </header>
        <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-5 pb-16" role="status">
          <div className="flex items-center gap-3 text-lg text-muted">
            <Spinner /> Opening your page…
          </div>
        </main>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex min-h-screen flex-col bg-white">
        <header className="mx-auto w-full max-w-2xl px-5 py-3">
          <Wordmark />
        </header>
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 pb-16">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-5xl">This link has expired.</h1>
          <p className="mt-4 text-xl leading-relaxed text-muted">{state.message}</p>
          <p className="mt-6 text-lg leading-relaxed text-muted">Ask your family to send you a new link.</p>
        </main>
      </div>
    );
  }

  const { view } = state;
  const memberName = firstName(view.member.name);
  const latest = view.messages[view.messages.length - 1] ?? null;
  const shownPaper = paper ?? view.documents[0] ?? null;

  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-5 py-3">
        <Wordmark />
        <span className="text-sm font-semibold uppercase tracking-[0.16em] text-muted">Private page</span>
      </header>

      <main className="mx-auto w-full max-w-2xl px-5 pb-16 pt-8 sm:pt-12">
        <p className="text-lg font-semibold text-muted">{view.elder.relationship}</p>
        <h1 className="mt-2 font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl">
          A message from {memberName}.
        </h1>

        {/* The message: very large text */}
        {latest ? (
          <section className="mt-10" aria-labelledby="latest-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="latest-heading" className="text-base font-semibold uppercase tracking-[0.14em] text-muted">
                Latest message
              </h2>
              <span className="text-base text-muted">{formatDateTime(latest.createdAt)}</span>
            </div>
            <p className="mt-4 whitespace-pre-wrap text-[1.75rem] font-medium leading-[1.45] text-ink sm:text-4xl sm:leading-[1.4]" lang={view.elder.languageCode}>
              {latest.text}
            </p>
          </section>
        ) : (
          <section className="mt-10">
            <p className="text-2xl leading-relaxed text-muted">No message yet. Check back soon.</p>
          </section>
        )}

        {/* Three very large buttons */}
        <section className="mt-10 grid gap-4" aria-label="Actions">
          {latest?.audioUrl ? (
            <AudioButton durationSeconds={latest.audioDuration} src={latest.audioUrl} label="Listen" variant="elder" />
          ) : (
            <button type="button" disabled className={buttonClass({ variant: "secondary", size: "xl", className: "w-full justify-start" })}>
              Listen
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setReplyOpen(true);
              setReplySent(false);
              setReplyError(null);
            }}
            aria-expanded={replyOpen}
            className={buttonClass({ variant: "secondary", size: "xl", className: "w-full justify-start" })}
          >
            Reply
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            capture="environment"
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
            disabled={paperBusy}
            className={buttonClass({ variant: "secondary", size: "xl", className: "w-full justify-start" })}
          >
            {paperBusy ? <Spinner /> : <Paperclip className="h-6 w-6" aria-hidden="true" />}
            {paperBusy ? "Reading the paper…" : "Show a paper"}
          </button>
        </section>

        {replySent && (
          <section className="rise mt-8 rounded-2xl bg-surface p-6" role="status">
            <h2 className="font-display text-3xl font-semibold leading-tight tracking-[-0.02em] text-ink">
              Your reply has reached {memberName}.
            </h2>
            <button
              type="button"
              onClick={() => {
                setReplySent(false);
                setReplyOpen(true);
              }}
              className={buttonClass({ variant: "secondary", size: "lg", className: "mt-5 w-full sm:w-auto" })}
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" /> Record another reply
            </button>
          </section>
        )}

        {replyOpen && (
          <section className="rise mt-8 rounded-2xl bg-surface p-5 sm:p-6" aria-labelledby="reply-heading">
            <h2 id="reply-heading" className="font-display text-3xl font-semibold leading-tight tracking-[-0.02em] text-ink">
              Speak your reply
            </h2>
            <p className="mt-2 text-lg leading-relaxed text-muted">Tap the microphone, speak, then tap stop. Up to 30 seconds.</p>

            {!clip ? (
              <div className="mt-6 flex justify-center">
                <Recorder
                  maxSeconds={30}
                  onComplete={onRecorded}
                  disabled={replyBusy}
                  label="Tap to speak your reply"
                  size="xl"
                />
              </div>
            ) : (
              <div className="mt-6">
                <div className="flex items-center gap-3 rounded-2xl bg-white p-3">
                  <audio controls src={clip.url} className="h-12 min-w-0 flex-1" aria-label="Listen to your reply before sending" />
                  <span className="flex-none text-base font-semibold tabular-nums text-muted">{formatClock(clip.duration)}</span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={clearClip} disabled={replyBusy} className={buttonClass({ variant: "secondary", size: "xl", className: "w-full" })}>
                    <RotateCcw className="h-5 w-5" aria-hidden="true" /> Again
                  </button>
                  <button type="button" onClick={sendReply} disabled={replyBusy} className={buttonClass({ variant: "primary", size: "xl", className: "w-full" })}>
                    {replyBusy ? <Spinner className="border-ink/20 border-t-ink" /> : <Send className="h-5 w-5" aria-hidden="true" />}
                    {replyBusy ? "Sending…" : "Send reply"}
                  </button>
                </div>
              </div>
            )}

            {replyBusy && (
              <p role="status" className="mt-4 flex items-center gap-2 text-base text-muted">
                <Spinner /> Sending your reply. Keep this page open.
              </p>
            )}
            {replyError && (
              <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base leading-relaxed text-danger">
                {replyError}
              </p>
            )}
          </section>
        )}

        {paperError && (
          <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-base leading-relaxed text-danger">
            {paperError}
          </p>
        )}

        {shownPaper && (
          <section className="rise mt-10 border-t border-line pt-8" aria-labelledby="paper-heading">
            <div className="flex items-center gap-2">
              <FileText className="h-6 w-6 text-muted" aria-hidden="true" />
              <h2 id="paper-heading" className="font-display text-3xl font-semibold leading-tight tracking-[-0.02em] text-ink">
                {shownPaper.title}
              </h2>
            </div>
            <div className="mt-5">
              <AudioButton durationSeconds={shownPaper.audioDuration} src={shownPaper.audioUrl} label="Listen to the paper" variant="elder" />
            </div>
            <p className="mt-5 whitespace-pre-wrap text-2xl leading-[1.55] text-ink" lang={view.elder.languageCode}>
              {shownPaper.translatedText}
            </p>
            <p className="mt-5 text-base leading-relaxed text-muted">
              This is only a read-aloud. It is not medical advice. Ask your doctor or pharmacist before changing any medicine.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
