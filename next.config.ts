import type { NextConfig } from "next";

import { buildSecurityHeaders } from "./lib/security/csp";

const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_BUILD_STAMP:
      process.env.NEXT_PUBLIC_BUILD_STAMP ?? new Date().toISOString(),
  },
  async headers() {
    return [
      { source: "/:path*", headers: buildSecurityHeaders(isDev) },
      // Elder links are private: never send the token as a Referer.
      { source: "/e/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};


export default nextConfig;
