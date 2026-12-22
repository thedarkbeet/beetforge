import { cookies } from "next/headers";
import crypto from "node:crypto";
import { env } from "prisma/config";

import { isSessionExpired, sessionExpiresAt } from "@/src/lib/auth/session-expiry";
import { prisma } from "@/src/lib/prisma";

const COOKIE_NAME = "session";

function sha256(input: string) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

function newToken() {
  return crypto.randomBytes(32).toString("hex");
}

export async function createSession(userId: string) {
  const token = newToken();
  const tokenHash = sha256(token);

  const expiresAt = sessionExpiresAt();

  await prisma.session.create({
    data: { userId, tokenHash, expiresAt },
  });

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env("NODE_ENV") === "production",
    path: "/",
    expires: expiresAt,
  });
}

/** Expires the session cookie in the current response. */
async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: env("NODE_ENV") === "production",
    path: "/",
    expires: new Date(0),
  });
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token)
    return;

  await prisma.session.deleteMany({
    where: { tokenHash: sha256(token) },
  });

  await clearSessionCookie();
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token)
    return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });

  // A stale cookie is cleared so the proxy stops treating the browser as signed in.
  if (!session || isSessionExpired(session.expiresAt)) {
    if (session)
      await prisma.session.deleteMany({ where: { id: session.id } });
    await clearSessionCookie();
    return null;
  }

  return { id: session.user.id, email: session.user.email };
}
