import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Aangan — call family more",
    template: "%s · Aangan",
  },
  description:
    "A voice bridge that helps you call family more. Record a note, your parents hear it in their language, and their reply comes back to you.",
  applicationName: "Aangan",
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
