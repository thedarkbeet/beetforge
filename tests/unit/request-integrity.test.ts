import { describe, expect, it } from "vitest";

import { checkRequestIntegrity, parseTrustedOrigins, targetOriginOf } from "../../src/lib/request-integrity";

const target = "https://beetforge.example";

function check(method: string, headers: Record<string, string>, trustedOrigins: string[] = []) {
  return checkRequestIntegrity({ method, headers: new Headers(headers), targetOrigin: target, trustedOrigins })?.code ?? null;
}

describe("request integrity (BF-14)", () => {
  it("lets safe methods through without an origin", () => {
    for (const method of ["GET", "HEAD", "OPTIONS", "get"])
      expect(check(method, {})).toBeNull();
  });

  it("accepts a same-origin JSON write and a same-origin write without a body", () => {
    expect(check("POST", { "origin": target, "content-type": "application/json", "content-length": "2" })).toBeNull();
    expect(check("PATCH", { "origin": target, "content-type": "Application/JSON; charset=utf-8", "content-length": "2" })).toBeNull();
    expect(check("POST", { origin: target })).toBeNull();
    expect(check("POST", { "origin": target, "content-length": "0" })).toBeNull();
  });

  it("rejects missing, opaque and foreign origins for every write method", () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      expect(check(method, {})).toBe("FORBIDDEN_ORIGIN");
      expect(check(method, { origin: "null" })).toBe("FORBIDDEN_ORIGIN");
      expect(check(method, { origin: "https://evil.example" })).toBe("FORBIDDEN_ORIGIN");
      expect(check(method, { origin: "http://beetforge.example" })).toBe("FORBIDDEN_ORIGIN");
      expect(check(method, { origin: "https://beetforge.example:8443" })).toBe("FORBIDDEN_ORIGIN");
      expect(check(method, { origin: "https://beetforge.example.evil.example" })).toBe("FORBIDDEN_ORIGIN");
    }
  });

  it("accepts configured trusted origins", () => {
    const trusted = parseTrustedOrigins("https://preview.example, http://localhost:3000/");
    expect(check("POST", { origin: "https://preview.example" }, trusted)).toBeNull();
    expect(check("POST", { origin: "http://localhost:3000" }, trusted)).toBeNull();
    expect(check("POST", { origin: "https://other.example" }, trusted)).toBe("FORBIDDEN_ORIGIN");
  });

  it("rejects a body that is not declared as JSON, after the origin check", () => {
    expect(check("POST", { "origin": target, "content-length": "5" })).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(check("POST", { "origin": target, "content-type": "text/plain", "content-length": "5" })).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(check("POST", { "origin": target, "content-type": "application/jsonx", "content-length": "5" })).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(check("POST", { "origin": target, "content-type": "text/plain", "transfer-encoding": "chunked" })).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(check("POST", { "origin": "https://evil.example", "content-type": "text/plain", "content-length": "5" })).toBe("FORBIDDEN_ORIGIN");
  });

  it("rejects a declared body over the size limit, after the media type check (BF-16)", () => {
    const json = { "origin": target, "content-type": "application/json" };
    const at = (length: number) => checkRequestIntegrity({ method: "POST", headers: new Headers({ ...json, "content-length": String(length) }), targetOrigin: target, maxBodyBytes: 100 })?.code ?? null;
    expect(at(100)).toBeNull();
    expect(at(101)).toBe("PAYLOAD_TOO_LARGE");
    expect(check("POST", { "origin": target, "content-type": "text/plain", "content-length": "999999" })).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(check("POST", { ...json, "content-length": String(16 * 1024 + 1) })).toBe("PAYLOAD_TOO_LARGE");
  });

  it("drops invalid trusted origin entries", () => {
    expect(parseTrustedOrigins(undefined)).toEqual([]);
    expect(parseTrustedOrigins("not a url, ,https://ok.example/path")).toEqual(["https://ok.example"]);
  });

  it("derives the target origin from forwarded headers, then Host", () => {
    const fallback = new URL("http://localhost:3000/api/skills");
    expect(targetOriginOf(new Headers({ "host": "internal:3000", "x-forwarded-host": "app.example", "x-forwarded-proto": "https" }), fallback)).toBe("https://app.example");
    expect(targetOriginOf(new Headers({ host: "127.0.0.1:4000" }), fallback)).toBe("http://127.0.0.1:4000");
    expect(targetOriginOf(new Headers(), fallback)).toBe("http://localhost:3000");
  });
});
