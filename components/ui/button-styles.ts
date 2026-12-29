import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "xl";

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-marigold text-ink hover:bg-[#e89c26] active:translate-y-px disabled:bg-marigold/50",
  secondary:
    "border border-line bg-white text-ink hover:border-ink/25 hover:bg-surface active:translate-y-px",
  ghost: "text-muted hover:bg-surface hover:text-ink",
  danger: "border border-danger/25 bg-white text-danger hover:bg-red-50",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-11 rounded-full px-4 text-sm font-semibold",
  md: "min-h-12 rounded-full px-5 text-[0.95rem] font-semibold",
  lg: "min-h-14 rounded-full px-7 text-base font-semibold",
  xl: "min-h-16 rounded-full px-8 text-lg font-semibold",
};

export function buttonClass({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: Variant;
  size?: Size;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-60",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}
