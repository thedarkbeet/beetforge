/**
 * BF-15: throttle counters against the disposable test database with a
 * controlled clock. Every case uses its own random email and IP.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { consumeAttempt, forgiveLogin, THROTTLE_RULES, throttleKey } from "../../src/server/auth/throttle";
import { testPrisma } from "../helpers/prisma";

const start = new Date("2026-12-22T12:00:00.000Z");
const at = (ms: number) => new Date(start.getTime() + ms);
const signals = () => ({ email: `${randomUUID()}@example.test`, ip: randomUUID() });
const created: string[] = [];

async function attempts(action: "login" | "register", s: { email: string; ip: string }, count: number, now = start) {
  created.push(throttleKey(action, "email", s.email), throttleKey(action, "ip", s.ip));
  const decisions = [];
  for (let i = 0; i < count; i++)
    decisions.push(await consumeAttempt(testPrisma, action, s, now));
  return decisions;
}

describe("auth throttle (BF-15)", () => {
  afterAll(async () => {
    await testPrisma.authThrottle.deleteMany({ where: { key: { in: created } } });
  });

  it("allows the login limit per email, then blocks with the time left in the window", async () => {
    const s = signals();
    const { limit, windowMs } = THROTTLE_RULES.login.email;
    expect((await attempts("login", s, limit)).every(d => d.allowed)).toBe(true);

    const blocked = await consumeAttempt(testPrisma, "login", s, at(5 * 60_000));
    expect(blocked).toEqual({ allowed: false, retryAfterSeconds: (windowMs - 5 * 60_000) / 1000 });
  });

  it("recovers once the window has passed, without a permanent lockout", async () => {
    const s = signals();
    const { limit, windowMs } = THROTTLE_RULES.login.email;
    await attempts("login", s, limit + 3);
    expect((await consumeAttempt(testPrisma, "login", s, at(windowMs - 1))).allowed).toBe(false);
    expect(await consumeAttempt(testPrisma, "login", s, at(windowMs))).toEqual({ allowed: true });
    // The new window counts from one again.
    for (let i = 1; i < limit; i++)
      expect((await consumeAttempt(testPrisma, "login", s, at(windowMs))).allowed).toBe(true);
    expect((await consumeAttempt(testPrisma, "login", s, at(windowMs))).allowed).toBe(false);
  });

  it("blocks by IP across different emails", async () => {
    const ip = randomUUID();
    const { limit } = THROTTLE_RULES.login.ip;
    for (let i = 0; i < limit; i++)
      expect((await attempts("login", { email: `${randomUUID()}@example.test`, ip }, 1))[0].allowed).toBe(true);
    expect((await attempts("login", { email: `${randomUUID()}@example.test`, ip }, 1))[0].allowed).toBe(false);
  });

  it("forgives a successful login: the email starts over and the IP loses one attempt", async () => {
    const s = signals();
    await attempts("login", s, 4);
    await forgiveLogin(testPrisma, s);
    expect(await testPrisma.authThrottle.findUnique({ where: { key: throttleKey("login", "email", s.email) } })).toBeNull();
    expect((await testPrisma.authThrottle.findUnique({ where: { key: throttleKey("login", "ip", s.ip) } }))?.count).toBe(3);
  });

  it("applies the registration limits per email within an hour", async () => {
    const s = signals();
    const { limit, windowMs } = THROTTLE_RULES.register.email;
    expect((await attempts("register", s, limit)).every(d => d.allowed)).toBe(true);
    expect(await consumeAttempt(testPrisma, "register", s, start)).toEqual({ allowed: false, retryAfterSeconds: windowMs / 1000 });
  });

  it("keeps login and registration counters separate", async () => {
    const s = signals();
    await attempts("register", s, THROTTLE_RULES.register.email.limit + 1);
    expect((await attempts("login", s, 1))[0].allowed).toBe(true);
  });

  it("stores digests, not emails or IPs", async () => {
    const s = signals();
    await attempts("login", s, 1);
    const keys = (await testPrisma.authThrottle.findMany({ where: { key: { in: created } } })).map(row => row.key);
    expect(keys.join(" ")).not.toContain(s.email);
    expect(keys.join(" ")).not.toContain(s.ip);
    expect(keys).toContain(throttleKey("login", "email", s.email));
  });

  it("counts concurrent attempts exactly", async () => {
    const s = signals();
    created.push(throttleKey("login", "email", s.email), throttleKey("login", "ip", s.ip));
    const decisions = await Promise.all(Array.from({ length: 25 }, () => consumeAttempt(testPrisma, "login", s, start)));
    expect(decisions.filter(d => d.allowed)).toHaveLength(THROTTLE_RULES.login.email.limit);
  });

  it("removes counters older than the longest window", async () => {
    const s = signals();
    await attempts("login", s, 1);
    await consumeAttempt(testPrisma, "login", signals(), at(61 * 60_000));
    expect(await testPrisma.authThrottle.findUnique({ where: { key: throttleKey("login", "email", s.email) } })).toBeNull();
  });
});
