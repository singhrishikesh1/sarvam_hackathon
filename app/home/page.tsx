"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Lamp } from "@/components/Lamp";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/ui/button-styles";
import * as api from "@/lib/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; elders: api.ElderSummary[] };

export default function HomePage() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  async function load() {
    setState({ status: "loading" });
    try {
      const elders = await api.listElders();
      setState({ status: "ready", elders });
    } catch (error) {
      if (error instanceof api.ApiError && error.code === "unauthorized") {
        router.replace("/login");
        return;
      }
      setState({ status: "error", message: error instanceof Error ? error.message : "Your lamps couldn't load." });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Home</p>
          <h1 className="mt-2 font-display text-4xl font-semibold leading-tight tracking-[-0.03em] text-ink">Your people</h1>
        </div>
        {state.status === "ready" && state.elders.length > 0 && (
          <Link href="/elder/new" className={buttonClass({ variant: "secondary", size: "sm", className: "self-start sm:self-auto" })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a parent
          </Link>
        )}
      </div>

      {state.status === "loading" && (
        <div className="mt-12 flex items-center gap-3 text-muted" role="status">
          <Spinner />
          Lighting your lamps…
        </div>
      )}

      {state.status === "error" && (
        <div className="mt-10 rounded-2xl bg-red-50 p-5" role="alert">
          <p className="text-base text-danger">{state.message}</p>
          <button type="button" onClick={load} className={buttonClass({ variant: "secondary", size: "sm", className: "mt-4" })}>
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" && state.elders.length === 0 && (
        <div className="mt-16 max-w-lg">
          <Lamp state={{ tone: "unlit", level: 0, label: "Not lit yet", text: "You haven't spoken yet.", daysSince: null }} name="Your parent" size="lg" />
          <h2 className="mt-6 font-display text-3xl font-semibold tracking-[-0.02em] text-ink">No lamps yet.</h2>
          <p className="mt-3 text-base leading-relaxed text-muted">
            Add a parent. Aangan gives them one private link and one round lamp. Your first note lights it.
          </p>
          <Link href="/elder/new" className={buttonClass({ variant: "primary", size: "lg", className: "mt-7" })}>
            Add a parent
          </Link>
        </div>
      )}

      {state.status === "ready" && state.elders.length > 0 && (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {state.elders.map((elder) => (
            <li key={elder.id}>
              <Link
                href={`/elder/${elder.id}`}
                className="flex min-h-28 items-center gap-5 px-1 py-6 transition-colors hover:bg-surface sm:gap-7"
              >
                <Lamp state={elder.lamp} name={elder.relationship} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-2xl font-semibold leading-tight text-ink">{elder.relationship}</span>
                    <span className="text-sm text-muted">{elder.name}</span>
                  </span>
                  <span className="mt-1.5 block text-base font-medium text-ink">{elder.lamp.text}</span>
                  <span className="mt-1 block truncate text-sm text-muted">
                    {elder.lastMessagePreview ?? "No notes yet."}
                  </span>
                  {elder.openReminderCount > 0 && (
                    <span className="mt-2 inline-block rounded-full bg-marigold-soft px-3 py-1 text-xs font-semibold text-ink">
                      {elder.openReminderCount} {elder.openReminderCount === 1 ? "reminder" : "reminders"}
                    </span>
                  )}
                  {typeof elder.callToday === "number" && elder.callToday >= 0.5 && (
                    <span className="mt-2 ml-2 inline-block rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink">
                      Call today · {Math.round(elder.callToday * 100)}%
                    </span>
                  )}
                </span>
                <ChevronRight className="h-5 w-5 flex-none text-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
