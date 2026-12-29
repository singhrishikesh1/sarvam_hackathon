import Link from "next/link";

import { cn } from "@/lib/utils";

export function Wordmark({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex min-h-11 items-center gap-2 font-display text-2xl font-semibold tracking-[-0.02em] text-ink", className)}
      aria-label="Aangan home"
    >
      Aangan
      <span className="mt-1 inline-block h-2 w-2 rounded-full bg-marigold" aria-hidden="true" />
    </Link>
  );
}


