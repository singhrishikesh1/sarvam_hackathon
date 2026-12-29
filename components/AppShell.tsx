"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { Wordmark } from "@/components/Brand";
import { SiteFooter } from "@/components/SiteFooter";
import { Spinner } from "@/components/Spinner";
import { cn } from "@/lib/utils";
import * as api from "@/lib/api";

const NAV = [
  { href: "/home", label: "Home" },
  { href: "/elder/new", label: "Add parent" },
  { href: "/settings", label: "Settings" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await api.signOut();
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2">
          <Wordmark />
          <nav className="ml-auto flex items-center gap-1" aria-label="Main navigation">
            {NAV.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/home" && pathname.startsWith("/elder/") && pathname !== "/elder/new");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold transition-colors",
                    active ? "bg-surface text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-muted transition-colors hover:text-ink disabled:opacity-60"
            >
              {signingOut ? <Spinner className="h-4 w-4" /> : "Sign out"}
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-10 pt-8 sm:pt-12">{children}</main>
      <SiteFooter />
    </div>
  );
}

