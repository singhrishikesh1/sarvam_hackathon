import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "A private message",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ElderLinkLayout({ children }: { children: React.ReactNode }) {
  return children;
}
