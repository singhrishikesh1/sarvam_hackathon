export type LampTone = "unlit" | "faint" | "dim" | "dimming" | "warm" | "bright";

export interface LampState {
  tone: LampTone;
  /** 0 (almost out) to 4 (brightest). */
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
  /** Always shown with the lamp, e.g. "You last spoke 6 days ago." */
  text: string;
  daysSince: number | null;
}

const DAY_MS = 86_400_000;

/**
 * One round lamp per elder. It is brightest after a recent exchange and dims
 * as the days pass. The text is the source of truth; the glow only echoes it.
 */
export function lampState(
  lastExchangeAt: string | null | undefined,
  now: Date = new Date(),
): LampState {
  if (!lastExchangeAt) {
    return {
      tone: "unlit",
      level: 0,
      label: "Not lit yet",
      text: "You haven't spoken yet.",
      daysSince: null,
    };
  }

  const then = new Date(lastExchangeAt).getTime();
  if (Number.isNaN(then)) {
    return {
      tone: "unlit",
      level: 0,
      label: "Not lit yet",
      text: "You haven't spoken yet.",
      daysSince: null,
    };
  }

  const days = Math.max(0, Math.floor((now.getTime() - then) / DAY_MS));
  const text =
    days === 0
      ? "You last spoke today."
      : days === 1
        ? "You last spoke yesterday."
        : `You last spoke ${days} days ago.`;

  if (days <= 1) return { tone: "bright", level: 4, label: "Bright", text, daysSince: days };
  if (days <= 3) return { tone: "warm", level: 3, label: "Warm", text, daysSince: days };
  if (days <= 6) return { tone: "dimming", level: 2, label: "Dimming", text, daysSince: days };
  if (days <= 13) return { tone: "dim", level: 1, label: "Dim", text, daysSince: days };
  return { tone: "faint", level: 0, label: "Faint", text, daysSince: days };
}
