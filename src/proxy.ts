import type { NextRequest } from "next/server";

import { NextResponse } from "next/server";

import { apiError } from "@/src/lib/api-errors";
import { checkRequestIntegrity, parseTrustedOrigins, targetOriginOf } from "@/src/lib/request-integrity";

const PUBLIC_ROUTES = ["/login", "/register", "/"];
const APP_PREFIX = "/app";
const API_PREFIX = "/api/";

// Optional, so prisma/config's `env()`, which throws when a variable is unset, does not fit.
// eslint-disable-next-line node/no-process-env
const trustedOrigins = parseTrustedOrigins(process.env.TRUSTED_ORIGINS);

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

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith(API_PREFIX))
    return guardApi(req);

  const session = req.cookies.get("session")?.value;

  const isAppRoute = pathname === APP_PREFIX || pathname.startsWith(`${APP_PREFIX}/`);
  const isPublicRoute = PUBLIC_ROUTES.includes(pathname);

  // unauthenticated, redirect to login
  if (isAppRoute && !session) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // authenticated, redirect to app
  if (session && (pathname === "/login" || pathname === "/register" || pathname === "/")) {
    const url = req.nextUrl.clone();
    url.pathname = "/app";
    return NextResponse.redirect(url);
  }

  // otherwise, redirect to home
  if (!isAppRoute && !isPublicRoute) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/app/:path*", "/login", "/register", "/"],
};
