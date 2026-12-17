import type { NextConfig } from "next";

/**
 * Security headers for every response (Phase 11-2).
 *
 * HSTS is sent without `preload` on purpose: preload is an irreversible
 * browser-list submission and is deferred. Browsers ignore HSTS on plain HTTP,
 * so sending it in development is harmless.
 *
 * `Referrer-Policy` is overridden for the public share card, whose share token
 * lives in the URL path. Next.js applies every matching header rule and the
 * last rule wins for a repeated header key, so the `/r/:path*` rule is listed
 * after the global `/:path*` rule. `tests/security-headers.test.ts` checks the
 * values and the rule order.
 */
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/r/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;
