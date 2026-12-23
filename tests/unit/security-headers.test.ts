import { describe, expect, it } from "vitest";

import { buildContentSecurityPolicy, createNonce, STATIC_SECURITY_HEADERS } from "../../src/lib/security-headers";

function directives(csp: string): Record<string, string[]> {
  return Object.fromEntries(csp.split("; ").map((directive) => {
    const [name, ...sources] = directive.split(" ");
    return [name, sources];
  }));
}

describe("security headers (BF-17)", () => {
  it("allows scripts only from self and the nonce in production", () => {
    const csp = directives(buildContentSecurityPolicy({ nonce: "abc123" }));
    expect(csp["script-src"]).toEqual(["'self'", "'nonce-abc123'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
    expect(csp["font-src"]).toEqual(["'self'"]);
    expect(csp["connect-src"]).toEqual(["'self'"]);
    expect(Object.values(csp).flat().join(" ")).not.toMatch(/unsafe-eval|vercel/);
  });

  it("adds eval only in development and vercel.live only on previews", () => {
    expect(directives(buildContentSecurityPolicy({ nonce: "n", dev: true }))["script-src"]).toContain("'unsafe-eval'");
    const preview = directives(buildContentSecurityPolicy({ nonce: "n", preview: true }));
    expect(preview["script-src"]).toContain("https://vercel.live");
    expect(preview["frame-src"]).toEqual(["https://vercel.live"]);
    expect(preview["frame-ancestors"]).toEqual(["'none'"]);
  });

  it("creates distinct base64 nonces with 128 bits", () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces)
      expect(nonce).toMatch(/^[A-Z0-9+/]{22}==$/i);
  });

  it("denies framing and MIME sniffing", () => {
    expect(STATIC_SECURITY_HEADERS).toContainEqual({ key: "X-Frame-Options", value: "DENY" });
    expect(STATIC_SECURITY_HEADERS).toContainEqual({ key: "X-Content-Type-Options", value: "nosniff" });
  });
});
