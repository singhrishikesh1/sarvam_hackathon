import type { LampState } from "@/lib/lamp";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "h-8 w-8",
  md: "h-12 w-12",
  lg: "h-20 w-20",
  xl: "h-28 w-28",
} as const;

/** A round lamp. Bright after a recent talk, dimmer as the days pass. */
export function Lamp({
  state,
  name,
  size = "md",
  className,
}: {
  state: LampState;
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      className={cn("lamp", SIZES[size], className)}
      data-level={state.level}
      data-tone={state.tone}
      role="img"
      aria-label={`${name}'s lamp is ${state.label.toLowerCase()}. ${state.text}`}
    />
  );
}

