import { createHash } from "node:crypto";

import type { PrismaClient } from "../../generated/prisma/client";

/**
 * Login and registration throttling (BF-15, SEC-05), agreed 2026-12-22.
 * Counters live in Postgres so every app instance shares them. Each key has a
 * fixed window: the first attempt opens it, and the count resets once it has
 * passed, so there is no permanent lockout.
 */
export type ThrottleRule = { limit: number; windowMs: number };

const MINUTE = 60_000;

export const THROTTLE_RULES = {
  /** Failed logins; a successful login clears the email counter. */
  login: { email: { limit: 10, windowMs: 15 * MINUTE }, ip: { limit: 30, windowMs: 15 * MINUTE } },
  /** Every registration attempt counts. */
  register: { email: { limit: 5, windowMs: 60 * MINUTE }, ip: { limit: 10, windowMs: 60 * MINUTE } },
} as const satisfies Record<string, Record<"email" | "ip", ThrottleRule>>;

export type ThrottleAction = keyof typeof THROTTLE_RULES;
type Signal = "email" | "ip";

/** Rows older than the longest window no longer affect any decision. */
const LONGEST_WINDOW_MS = Math.max(
  ...Object.values(THROTTLE_RULES).flatMap(rules => Object.values(rules).map(rule => rule.windowMs)),
);

type Db = Pick<PrismaClient, "$queryRaw" | "$executeRaw">;

/** Key for one counter. The value is hashed, so no email or IP is stored. */
export function throttleKey(action: ThrottleAction, signal: Signal, value: string): string {
  return `${action}:${signal}:${createHash("sha256").update(value).digest("hex")}`;
}

/**
 * The client IP. Vercel overwrites `X-Forwarded-For` with the connecting
 * address, so its first entry is trustworthy there. Elsewhere a client could
 * choose it, which only lets it pick its own IP counter; the email counter
 * still applies.
 */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || headers.get("x-real-ip")?.trim()
    || "unknown";
}

export type ThrottleDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counts one attempt against the email and IP counters of an action, in one
 * atomic statement per counter, before any password work. Counting first
 * means concurrent requests cannot slip past the limit together. Returns the
 * longest wait when a counter is over its limit.
 */
export async function consumeAttempt(
  db: Db,
  action: ThrottleAction,
  signals: Record<Signal, string>,
  now: Date,
): Promise<ThrottleDecision> {
  let retryAfterMs = 0;
  for (const signal of ["email", "ip"] as const) {
    const rule = THROTTLE_RULES[action][signal];
    const expired = new Date(now.getTime() - rule.windowMs);
    const [row] = await db.$queryRaw<{ count: number; windowStart: Date }[]>`
      INSERT INTO "AuthThrottle" ("key", "windowStart", "count")
      VALUES (${throttleKey(action, signal, signals[signal])}, ${now}::timestamp(3), 1)
      ON CONFLICT ("key") DO UPDATE SET
        "windowStart" = CASE WHEN "AuthThrottle"."windowStart" <= ${expired}::timestamp(3)
          THEN EXCLUDED."windowStart" ELSE "AuthThrottle"."windowStart" END,
        "count" = CASE WHEN "AuthThrottle"."windowStart" <= ${expired}::timestamp(3)
          THEN 1 ELSE "AuthThrottle"."count" + 1 END
      RETURNING "count", "windowStart"`;
    if (row.count > rule.limit)
      retryAfterMs = Math.max(retryAfterMs, row.windowStart.getTime() + rule.windowMs - now.getTime());
  }

  await db.$executeRaw`
    DELETE FROM "AuthThrottle" WHERE "windowStart" < ${new Date(now.getTime() - LONGEST_WINDOW_MS)}::timestamp(3)`;

  return retryAfterMs > 0
    ? { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) }
    : { allowed: true };
}

/**
 * A successful login: the email counter starts over, and the attempt is
 * taken back from the IP counter, so only failures accumulate.
 */
export async function forgiveLogin(db: Db, signals: Record<Signal, string>): Promise<void> {
  await db.$executeRaw`DELETE FROM "AuthThrottle" WHERE "key" = ${throttleKey("login", "email", signals.email)}`;
  await db.$executeRaw`
    UPDATE "AuthThrottle" SET "count" = GREATEST("count" - 1, 0)
    WHERE "key" = ${throttleKey("login", "ip", signals.ip)}`;
}
