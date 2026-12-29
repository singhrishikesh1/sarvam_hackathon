"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Spinner } from "@/components/Spinner";
import { formatClock } from "@/lib/utils";
import { cn } from "@/lib/utils";

type RecorderState = "idle" | "requesting" | "recording" | "preparing";

export function Recorder({
  maxSeconds = 30,
  onComplete,
  disabled = false,
  label = "Record a voice note",
  size = "lg",
  className,
}: {
  maxSeconds?: number;
  onComplete: (blob: Blob, durationSeconds: number) => void | Promise<void>;
  disabled?: boolean;
  label?: string;
  size?: "md" | "lg" | "xl";
  className?: string;
}) {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // ignore teardown errors
        }
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopTracks() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function clearTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser can't record audio. Try a newer Chrome, Safari or Firefox.");
      return;
    }
    setState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
      const mimeType = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        clearTimer();
        stopTracks();
        const duration = Math.min(maxSeconds, Math.max(0.2, (Date.now() - startedAtRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (!mountedRef.current) return;
        if (blob.size === 0) {
          setState("idle");
          setElapsed(0);
          setError("That recording came back empty. Try again.");
          return;
        }
        setState("preparing");
        try {
          await completeRef.current(blob, duration);
        } catch {
          if (mountedRef.current) setError("That recording couldn't be prepared. Try again.");
        } finally {
          if (mountedRef.current) {
            setState("idle");
            setElapsed(0);
          }
        }
      };

      recorder.start(250);
      setState("recording");
      setElapsed(0);
      timerRef.current = setInterval(() => {
        const next = Math.min(maxSeconds * 1000, Date.now() - startedAtRef.current);
        setElapsed(next);
        // Stop automatically at the limit. Never rely on the user remembering.
        if (next >= maxSeconds * 1000 && recorder.state !== "inactive") {
          clearTimer();
          recorder.stop();
        }
      }, 100);
    } catch (permissionError) {
      stopTracks();
      setState("idle");
      const name = permissionError instanceof DOMException ? permissionError.name : "";
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone permission was blocked. Allow the microphone in your browser settings, then try again."
          : name === "NotFoundError"
            ? "No microphone was found on this device."
            : "The microphone couldn't start. Close other apps using it and try again.",
      );
    }
  }

  function stop() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      clearTimer();
      setState("preparing");
      recorder.stop();
    }
  }

  const recording = state === "recording";
  const busy = state === "requesting" || state === "preparing";
  const seconds = elapsed / 1000;
  const sizeClass = size === "xl" ? "h-24 w-24" : size === "lg" ? "h-18 w-18" : "h-14 w-14";
  const iconClass = size === "xl" ? "h-9 w-9" : size === "lg" ? "h-7 w-7" : "h-5 w-5";

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <button
        type="button"
        onClick={recording ? stop : start}
        disabled={disabled || busy}
        className={cn(
          "relative inline-flex items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-[#2d2842] disabled:opacity-50",
          recording && "recording-ring bg-marigold text-ink hover:bg-marigold",
          sizeClass,
        )}
        aria-label={recording ? "Stop recording" : label}
        aria-pressed={recording}
      >
        {busy ? (
          <Spinner className="h-6 w-6 border-white/30 border-t-white" />
        ) : recording ? (
          <Square className={cn(iconClass, "fill-current")} aria-hidden="true" />
        ) : (
          <Mic className={iconClass} aria-hidden="true" />
        )}
      </button>
      <p className="mt-3 text-sm font-semibold text-ink" aria-live="polite">
        {recording
          ? `Recording ${formatClock(seconds)} · stops at ${formatClock(maxSeconds)}`
          : state === "requesting"
            ? "Waiting for microphone…"
            : state === "preparing"
              ? "Preparing…"
              : label}
      </p>
      {!recording && !busy && (
        <p className="mt-1 text-xs text-muted">Up to {maxSeconds} seconds. Stops by itself.</p>
      )}
      {error && (
        <p role="alert" className="mt-3 max-w-sm text-sm leading-relaxed text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

