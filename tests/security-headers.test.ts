import { describe, expect, test } from "vitest";

import nextConfig from "../next.config";

/**
 * Security header configuration (Phase 11-2). No database, no server.
 *
 * The rules are read from `next.config.ts` so the test checks what is shipped.
 * Next.js applies every matching rule and the last rule wins for a repeated
 * header key, so the share-card rule must appear after the global rule.
 */

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

async function loadRules(): Promise<HeaderRule[]> {
  const headers = nextConfig.headers;
  if (typeof headers !== "function") {
    throw new Error("next.config.ts must define a headers() function.");
  }
  return await headers();
}

function ruleFor(rules: HeaderRule[], source: string): HeaderRule {
  const rule = rules.find((item) => item.source === source);
  if (rule === undefined) {
    throw new Error(`next.config.ts is missing a header rule for "${source}".`);
  }
  return rule;
}

function valueOf(rule: HeaderRule, key: string): string | undefined {
  return rule.headers.find((header) => header.key.toLowerCase() === key.toLowerCase())?.value;
}

describe("security headers: global rule", () => {
  test("x-powered-by is disabled", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  test("every global security header is configured with the expected value", async () => {
    const rule = ruleFor(await loadRules(), "/:path*");

    expect(valueOf(rule, "X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf(rule, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(valueOf(rule, "X-Frame-Options")).toBe("DENY");
    expect(valueOf(rule, "Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    );
  });

  test("Strict-Transport-Security is two years, includes subdomains and never preload", async () => {
    const hsts = valueOf(ruleFor(await loadRules(), "/:path*"), "Strict-Transport-Security");

    expect(hsts).toBe("max-age=63072000; includeSubDomains");
    expect(hsts).not.toMatch(/preload/i);
  });
});

describe("security headers: public share card", () => {
  test("the share-card rule sets Referrer-Policy to no-referrer", async () => {
    const rule = ruleFor(await loadRules(), "/r/:path*");

    expect(valueOf(rule, "Referrer-Policy")).toBe("no-referrer");
  });

  test("the share-card rule overrides only Referrer-Policy and comes last", async () => {
    const rules = await loadRules();
    const globalIndex = rules.findIndex((rule) => rule.source === "/:path*");
    const shareIndex = rules.findIndex((rule) => rule.source === "/r/:path*");

    expect(globalIndex).toBeGreaterThanOrEqual(0);
    expect(shareIndex).toBeGreaterThan(globalIndex);
    expect(rules[shareIndex].headers).toEqual([
      { key: "Referrer-Policy", value: "no-referrer" },
    ]);
  });
});
