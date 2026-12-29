"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { formatClock } from "@/lib/utils";
import { cn } from "@/lib/utils";

/**
 * Plays real audio when `src` is present (signed Supabase Storage URL).
 * Falls back to a timer only when a caller has a duration but no audio URL.
 */
export function AudioButton({
  durationSeconds,
  src,
  label = "Listen",
  variant = "default",
  className,
}: {
  durationSeconds?: number;
  src?: string;
  label?: string;
  variant?: "default" | "elder" | "quiet";
  className?: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(Math.max(0, durationSeconds ?? 0));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(Math.max(0, durationSeconds ?? 0));
    setError(null);
  }, [src, durationSeconds]);

  async function toggle() {
    setError(null);
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      return;
    }
    try {
      if (audio.ended || (duration > 0 && current >= duration - 0.05)) audio.currentTime = 0;
      await audio.play();
    } catch {
      setError("Audio couldn't play. Try again.");
    }
  }

  if (!src) return null;

  const elder = variant === "elder";
  const quiet = variant === "quiet";
  const percent = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const showProgress = playing || current > 0;

  return (
    <div className={cn("w-full", className)}>
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            if (Number.isFinite(value) && value > 0) setDuration(value);
          }}
          onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrent(0);
          }}
          onError={() => {
            setPlaying(false);
            setError("Audio couldn't load. The text is just below.");
          }}
        />
      )}
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors",
          elder
            ? "min-h-16 w-full bg-ink px-6 text-lg text-white hover:bg-[#2d2842]"
            : quiet
              ? "min-h-11 px-2 text-sm text-muted hover:text-ink"
              : "min-h-11 border border-line bg-white px-4 text-sm text-ink hover:bg-surface",
        )}
        aria-label={playing ? `Pause ${label.toLowerCase()}` : label}
        aria-pressed={playing}
      >
        {playing ? (
          <Pause className={cn(elder ? "h-6 w-6" : "h-4 w-4", "fill-current")} aria-hidden="true" />
        ) : (
          <Play className={cn(elder ? "h-6 w-6" : "h-4 w-4", "translate-x-0.5 fill-current")} aria-hidden="true" />
        )}
        {label}
      </button>
      {showProgress && (
        <div className={cn("mt-2", elder ? "w-full" : "max-w-xs")}>
          <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
            <div className="h-full rounded-full bg-marigold transition-[width] duration-500" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1 text-xs tabular-nums text-muted" aria-live="off">
            {formatClock(current)} / {duration > 0 ? formatClock(duration) : "--:--"}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs leading-relaxed text-danger">
          {error}
        </p>
      )}
    </div>
  );
}


