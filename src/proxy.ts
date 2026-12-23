import type { NextRequest } from "next/server";

import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { checkRequestIntegrity, parseTrustedOrigins, targetOriginOf } from "@/src/lib/request-integrity";
import { buildContentSecurityPolicy, createNonce } from "@/src/lib/security-headers";

const SIGNED_OUT_ROUTES = ["/login", "/register", "/"];
const APP_PREFIX = "/app";
const API_PREFIX = "/api/";

// Optional variables, so prisma/config's `env()`, which throws when one is unset, does not fit.
/* eslint-disable node/no-process-env */
const trustedOrigins = parseTrustedOrigins(process.env.TRUSTED_ORIGINS);
const cspOptions = { dev: process.env.NODE_ENV === "development", preview: process.env.VERCEL_ENV === "preview" };
/* eslint-enable node/no-process-env */

/** Rejects cross-origin writes and non-JSON bodies before any handler runs (BF-14). */
function guardApi(req: NextRequest) {
  const failure = checkRequestIntegrity({
    method: req.method,
    headers: req.headers,
    targetOrigin: targetOriginOf(req.headers, req.nextUrl),
    trustedOrigins,
  });
  if (!failure)
    return NextResponse.next();
  const res = apiError(failure.code, failure.error);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

/**
 * Renders a page under a Content Security Policy with a fresh nonce (BF-17).
 * Next.js reads the nonce from the request's CSP header and applies it to its
 * scripts; the response header enforces the same policy in the browser.
 */
function withCsp(req: NextRequest) {
  const csp = buildContentSecurityPolicy({ nonce: createNonce(), ...cspOptions });
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

/** Redirects between the signed-out pages and the dashboard by cookie presence. */
function redirectForSession(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = req.cookies.get("session")?.value;
  const isAppRoute = pathname === APP_PREFIX || pathname.startsWith(`${APP_PREFIX}/`);

  // unauthenticated, redirect to login
  if (isAppRoute && !session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // authenticated, redirect to app
  if (session && SIGNED_OUT_ROUTES.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }

  return null;
}

export function proxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith(API_PREFIX))
    return guardApi(req);
  return redirectForSession(req) ?? withCsp(req);
}

export const config = {
  // API routes, and every page path: anything outside Next.js assets without
  // a file extension, so unknown paths get the CSP on their 404 page too.
  matcher: ["/api/:path*", "/((?!api/|_next/static|_next/image|.*\\.).*)"],
};
