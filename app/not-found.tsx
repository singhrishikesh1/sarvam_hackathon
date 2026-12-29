import Link from "next/link";

import { Wordmark } from "@/components/Brand";
import { buttonClass } from "@/components/ui/button-styles";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="mx-auto w-full max-w-3xl px-5 py-3">
        <Wordmark />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16">
        <p className="font-display text-7xl font-semibold leading-none text-marigold">404</p>
        <h1 className="mt-4 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">This page isn&apos;t here.</h1>
        <p className="mt-3 text-base leading-relaxed text-muted">The link may have changed, or the page may have moved.</p>
        <Link href="/" className={buttonClass({ variant: "primary", size: "md", className: "mt-7 self-start" })}>
          Back to Aangan
        </Link>
      </main>
    </div>
  );
}
