import { describe, expect, inject, it } from "vitest";

import { STATIC_SECURITY_HEADERS } from "../../src/lib/security-headers";

// BF-17: browser security headers on pages, assets and API responses.
describe("security headers (BF-17)", () => {
  const get = (path: string) => fetch(`${inject("baseUrl")}${path}`, { redirect: "manual" });

  const expectStaticHeaders = (res: Response, label: string) => {
    for (const { key, value } of STATIC_SECURITY_HEADERS)
      expect(res.headers.get(key), `${label} ${key}`).toBe(value);
  };

  const nonceOf = (res: Response) => res.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];

  it("serves pages with a per-request nonce that every script carries", async () => {
    const first = await get("/");
    const html = await first.text();
    expect(first.status).toBe(200);
    expectStaticHeaders(first, "/");

    const nonce = nonceOf(first);
    expect(nonce).toBeTruthy();
    const csp = first.headers.get("content-security-policy")!;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-inline' 'nonce");

    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts)
      expect(tag).toContain(`nonce="${nonce}"`);

    const second = await get("/");
    expect(nonceOf(second)).toBeTruthy();
    expect(nonceOf(second)).not.toBe(nonce);
  });

  it("applies the CSP to the login and register pages", async () => {
    for (const path of ["/login", "/register"]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(nonceOf(res), path).toBeTruthy();
      expectStaticHeaders(res, path);
    }
  });

  it("keeps the signed-out redirect from the dashboard", async () => {
    const res = await get("/app");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?next=%2Fapp");
  });

  it("answers an unknown path with a 404 page under the CSP, not a redirect", async () => {
    const res = await get("/no-such-page");
    expect(res.status).toBe(404);
    expect(nonceOf(res)).toBeTruthy();
  });

  it("sends the static headers on API responses and assets", async () => {
    const api = await get("/api/auth/me");
    expectStaticHeaders(api, "/api/auth/me");
    expect(api.headers.get("cache-control")).toBe("private, no-store");

    const icon = await get("/thebeet-logo.svg");
    expect(icon.status).toBe(200);
    expectStaticHeaders(icon, "/thebeet-logo.svg");
  });
});
