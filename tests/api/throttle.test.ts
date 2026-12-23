import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import { THROTTLE_RULES, throttleKey } from "../../src/server/auth/throttle";
import { apiFetch, createUserTracker, extractSessionCookie, TEST_PASSWORD, testPrisma, uniqueEmail } from "../helpers";

// BF-15 (SEC-05): login and registration throttling over HTTP. Recovery is
// simulated by moving a counter's window into the past in the test database.
describe("auth throttling (BF-15)", () => {
  const users = createUserTracker();
  const keys: string[] = [];
  let account: TestUser;

  const login = (email: string, password: string, ip?: string) =>
    apiFetch<{ error: string; code?: string }>("/api/auth/login", { method: "POST", body: { email, password }, ip });

  const expire = async (key: string, windowMs: number) => {
    keys.push(key);
    await testPrisma.authThrottle.update({ where: { key }, data: { windowStart: new Date(Date.now() - windowMs - 1000) } });
  };

  beforeAll(async () => {
    account = await users.create("throttle");
  });

  afterAll(async () => {
    await testPrisma.authThrottle.deleteMany({ where: { key: { in: keys } } });
    await users.cleanup();
  });

  it("returns 429 with Retry-After after too many failed logins for an email, even with the right password", async () => {
    const { limit, windowMs } = THROTTLE_RULES.login.email;
    keys.push(throttleKey("login", "email", account.email));
    for (let i = 0; i < limit; i++)
      expect((await login(account.email, "wrongPassword!")).status).toBe(401);

    const blocked = await login(account.email, TEST_PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.data).toMatchObject({ code: "RATE_LIMITED" });
    expect(blocked.data.error).toMatch(/^Too many attempts\. Try again in \d+ minutes?\.$/);
    expect(extractSessionCookie(blocked.setCookie)).toBeNull();
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(windowMs / 1000);
    expect(blocked.headers.get("cache-control")).toBe("private, no-store");

    // The email is normalized before counting.
    expect((await login(`  ${account.email.toUpperCase()} `, TEST_PASSWORD)).status).toBe(429);
  });

  it("lets the account log in again after the window", async () => {
    await expire(throttleKey("login", "email", account.email), THROTTLE_RULES.login.email.windowMs);
    const res = await login(account.email, TEST_PASSWORD);
    expect(res.status).toBe(200);
    expect(extractSessionCookie(res.setCookie)).toBeTruthy();
    // A successful login cleared the counter.
    expect(await testPrisma.authThrottle.findUnique({ where: { key: throttleKey("login", "email", account.email) } })).toBeNull();
  });

  it("does not count successful logins toward the email limit", async () => {
    const { limit } = THROTTLE_RULES.login.email;
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < limit - 1; i++)
        expect((await login(account.email, "wrongPassword!")).status).toBe(401);
      expect((await login(account.email, TEST_PASSWORD)).status).toBe(200);
    }
  });

  it("blocks an IP after too many failed logins across emails, and only that IP", async () => {
    const ip = "198.51.100.7";
    keys.push(throttleKey("login", "ip", ip));
    for (let i = 0; i < THROTTLE_RULES.login.ip.limit; i++) {
      const email = uniqueEmail("throttle-ip");
      keys.push(throttleKey("login", "email", email));
      expect((await login(email, "wrongPassword!", ip)).status).toBe(401);
    }
    expect((await login(account.email, TEST_PASSWORD, ip)).status).toBe(429);
    expect((await login(account.email, TEST_PASSWORD, "198.51.100.8")).status).toBe(200);

    await expire(throttleKey("login", "ip", ip), THROTTLE_RULES.login.ip.windowMs);
    expect((await login(account.email, TEST_PASSWORD, ip)).status).toBe(200);
  });

  it("limits registration attempts per email, duplicates included", async () => {
    const email = users.track(uniqueEmail("throttle-reg"));
    keys.push(throttleKey("register", "email", email));
    const statuses = [];
    for (let i = 0; i < THROTTLE_RULES.register.email.limit + 1; i++)
      statuses.push((await apiFetch("/api/auth/register", { method: "POST", body: { email, password: TEST_PASSWORD } })).status);
    expect(statuses).toEqual([201, 409, 409, 409, 409, 429]);
  });

  it("limits registrations per IP and creates no account when blocked", async () => {
    const ip = "203.0.113.9";
    keys.push(throttleKey("register", "ip", ip));
    for (let i = 0; i < THROTTLE_RULES.register.ip.limit; i++) {
      const email = users.track(uniqueEmail("throttle-reg-ip"));
      keys.push(throttleKey("register", "email", email));
      expect((await apiFetch("/api/auth/register", { method: "POST", body: { email, password: TEST_PASSWORD }, ip })).status).toBe(201);
    }
    const email = users.track(uniqueEmail("throttle-reg-ip"));
    keys.push(throttleKey("register", "email", email));
    const res = await apiFetch("/api/auth/register", { method: "POST", body: { email, password: TEST_PASSWORD }, ip });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(await testPrisma.user.count({ where: { email } })).toBe(0);
  });

  it("does not count invalid bodies", async () => {
    const res = await apiFetch("/api/auth/login", { method: "POST", body: { email: account.email } });
    expect(res.status).toBe(400);
  });
});
