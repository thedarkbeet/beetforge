import type { ApiErrorCode } from "@/src/lib/api-errors";

import { REQUEST_BODY_MAX_BYTES } from "../entities/skill/limits";

/** Methods that never change state; every other method is a write. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type IntegrityRequest = {
  method: string;
  headers: Headers;
  /** The origin the request was addressed to, e.g. `https://beetforge.thebeet.dev`. */
  targetOrigin: string;
  /** Extra trusted origins configured for the environment (`TRUSTED_ORIGINS`). */
  trustedOrigins?: readonly string[];
  /** Largest accepted `Content-Length` (BF-16). */
  maxBodyBytes?: number;
};

export type IntegrityFailure = { code: ApiErrorCode; error: string };

/**
 * Parses the comma-separated `TRUSTED_ORIGINS` value into normalized origins.
 * Invalid entries are dropped, so a typo can only make the policy stricter.
 */
export function parseTrustedOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      try {
        const { origin } = new URL(entry);
        return origin === "null" ? [] : [origin];
      }
      catch {
        return [];
      }
    });
}

/**
 * The origin a request was addressed to, from the headers the browser and the
 * hosting proxy set. A cross-site page cannot change `Host` or forwarded
 * headers on a victim's request, so comparing `Origin` with it detects CSRF.
 */
export function targetOriginOf(headers: Headers, fallback: URL): string {
  const first = (name: string) => headers.get(name)?.split(",")[0]?.trim() || null;
  const host = first("x-forwarded-host") ?? first("host") ?? fallback.host;
  const proto = first("x-forwarded-proto") ?? fallback.protocol.replace(/:$/, "");
  return `${proto}://${host}`;
}

function hasBody(headers: Headers): boolean {
  const length = headers.get("content-length");
  if (length !== null)
    return Number(length) !== 0;
  return headers.has("transfer-encoding");
}

function isJson(contentType: string | null): boolean {
  return contentType?.split(";")[0]?.trim().toLowerCase() === "application/json";
}

/**
 * Request integrity for writes (BF-14, SEC-03). Rejects a write whose `Origin`
 * is missing or untrusted (403), a write carrying a body that is not declared
 * as JSON (415), and a declared body larger than the limit (413, BF-16).
 * Safe methods always pass. Returns null when the request may proceed to its
 * handler.
 */
export function checkRequestIntegrity(req: IntegrityRequest): IntegrityFailure | null {
  if (SAFE_METHODS.has(req.method.toUpperCase()))
    return null;

  const origin = req.headers.get("origin");
  const trusted = new Set([new URL(req.targetOrigin).origin, ...(req.trustedOrigins ?? [])]);
  if (!origin || origin === "null" || !trusted.has(origin))
    return { code: "FORBIDDEN_ORIGIN", error: "Request origin is not allowed" };

  if (hasBody(req.headers) && !isJson(req.headers.get("content-type")))
    return { code: "UNSUPPORTED_MEDIA_TYPE", error: "Send the request body as application/json" };

  const maxBodyBytes = req.maxBodyBytes ?? REQUEST_BODY_MAX_BYTES;
  if (Number(req.headers.get("content-length") ?? 0) > maxBodyBytes)
    return { code: "PAYLOAD_TOO_LARGE", error: `Request body must be at most ${maxBodyBytes} bytes` };

  return null;
}
