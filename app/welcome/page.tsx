import type { Metadata } from "next";
import Link from "next/link";

import { Wordmark } from "@/components/Brand";
import { Lamp } from "@/components/Lamp";
import { SiteFooter } from "@/components/SiteFooter";
import { buttonClass } from "@/components/ui/button-styles";

const STEPS = [
  {
    title: "Record 30 seconds",
    body: "Say it the way you would on a phone call. Aangan turns it into their language and speaks it in your voice.",
  },
  {
    title: "They tap Listen, then Reply",
    body: "No app and no password. One private link opens a page with very large text and buttons.",
  },
  {
    title: "You get their reply",
    body: "Read it in your language, hear it aloud, and keep the small things they mention as reminders.",
  },
];

export const metadata: Metadata = { title: "How Aangan works" };

export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-5 py-3">
        <Wordmark />
        <Link href="/login" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-muted hover:text-ink">
          Sign in
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-8 pt-14 sm:pt-24">
        <section>
          <Lamp
            state={{ tone: "bright", level: 4, label: "Bright", text: "You last spoke today.", daysSince: 0 }}
            name="Maa"
            size="lg"
            className="mb-8"
          />
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Aangan</p>
          <h1 className="mt-4 max-w-2xl font-display text-5xl font-semibold leading-[1.04] tracking-[-0.03em] text-ink sm:text-6xl">
            Call family more, even when you can&apos;t call.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            Send a 30-second voice note. Your parents hear it in their language and your voice, and reply with one tap.
          </p>
          <Link href="/login" className={buttonClass({ variant: "primary", size: "lg", className: "mt-8" })}>
            Get started
          </Link>
        </section>

        <section className="mt-20 border-t border-line pt-10" aria-labelledby="how-heading">
          <h2 id="how-heading" className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
            How it works
          </h2>
          <ol className="mt-6 divide-y divide-line">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-5 py-6">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-marigold-soft font-display text-lg font-semibold text-ink" aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-display text-xl font-semibold text-ink">{step.title}</h3>
                  <p className="mt-1.5 max-w-xl text-base leading-relaxed text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16">
          <p className="max-w-xl text-base leading-relaxed text-muted">
            Every parent gets one round lamp. It stays bright after a recent talk and dims as the days pass, with the truth in words: “You last spoke 6 days ago.”
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
