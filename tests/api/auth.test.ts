import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createUserTracker,
  extractSessionCookie,
  isSessionCleared,
  TEST_PASSWORD,
  testPrisma,
  uniqueEmail,
} from "../helpers";

describe("/api/auth", () => {
  const users = createUserTracker();
  const testPassword = TEST_PASSWORD;

  // Registered account for login, identity and logout cases. Registration
  // cases create their own accounts, so every case can run on its own.
  let existing: TestUser;

  beforeAll(async () => {
    existing = await users.create("auth");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  describe("pOST /api/auth/register", () => {
    it("returns 400 for password shorter than 8 characters", async () => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: { email: uniqueEmail("short-pass"), password: "short" },
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 400 for empty email", async () => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: { email: "", password: testPassword },
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 201 and creates user on valid input", async () => {
      const testEmail = users.track(uniqueEmail("auth-register"));

      const res = await apiFetch<{ user: { id: string; email: string } }>("/api/auth/register", {
        method: "POST",
        body: { email: testEmail, password: testPassword },
      });

      expect(res.status).toBe(201);
      expect(res.data.user).toBeDefined();
      expect(res.data.user.email).toBe(testEmail.toLowerCase());
      expect(res.data.user.id).toBeDefined();
    });

    it("returns 409 when user already exists", async () => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: { email: existing.email, password: testPassword },
      });

      expect(res.status).toBe(409);
      expect(res.data).toHaveProperty("error");
    });
  });

  describe("pOST /api/auth/login", () => {
    it("returns 400 for empty credentials", async () => {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: "", password: "" },
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 401 for wrong email", async () => {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: "nonexistent@example.test", password: testPassword },
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 401 for wrong password", async () => {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: existing.email, password: "wrongPassword123!" },
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 200 and sets session cookie on valid credentials", async () => {
      const res = await apiFetch<{ ok: boolean }>("/api/auth/login", {
        method: "POST",
        body: { email: existing.email, password: testPassword },
      });

      expect(res.status).toBe(200);
      expect(res.data.ok).toBe(true);
      expect(res.setCookie).toBeTruthy();

      const sessionCookie = extractSessionCookie(res.setCookie);
      expect(sessionCookie).toBeTruthy();
      expect(sessionCookie).toMatch(/^session=.+/);
    });
  });

  describe("gET /api/auth/me", () => {
    it("returns 401 without session cookie", async () => {
      const res = await apiFetch("/api/auth/me", {
        method: "GET",
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 200 with user info when authenticated", async () => {
      // First login to get a session cookie
      const loginRes = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: existing.email, password: testPassword },
      });
      const sessionCookie = extractSessionCookie(loginRes.setCookie);
      expect(sessionCookie).toBeTruthy();

      // Then call /me with the cookie
      const res = await apiFetch<{ user: { id: string; email: string } }>("/api/auth/me", {
        method: "GET",
        cookie: sessionCookie!,
      });

      expect(res.status).toBe(200);
      expect(res.data.user).toBeDefined();
      expect(res.data.user.email).toBe(existing.email.toLowerCase());
    });
  });

  describe("pOST /api/auth/logout", () => {
    it("returns 200 and clears session cookie", async () => {
      // First login to get a session cookie
      const loginRes = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: existing.email, password: testPassword },
      });
      const sessionCookie = extractSessionCookie(loginRes.setCookie);
      expect(sessionCookie).toBeTruthy();

      // Then logout
      const res = await apiFetch<{ ok: boolean }>("/api/auth/logout", {
        method: "POST",
        cookie: sessionCookie!,
      });

      expect(res.status).toBe(200);
      expect(res.data.ok).toBe(true);
      expect(res.setCookie).toBeTruthy();
      expect(isSessionCleared(res.setCookie)).toBe(true);
    });

    it("returns 200 even without session cookie (idempotent)", async () => {
      const res = await apiFetch<{ ok: boolean }>("/api/auth/logout", {
        method: "POST",
      });

      expect(res.status).toBe(200);
      expect(res.data.ok).toBe(true);
    });
  });

  // BF-12: SEC-01 session lifecycle. Each case logs in on its own.
  describe("session lifecycle (BF-12)", () => {
    async function login(email = existing.email) {
      const res = await apiFetch("/api/auth/login", { method: "POST", body: { email, password: testPassword } });
      expect(res.status).toBe(200);
      return extractSessionCookie(res.setCookie)!;
    }
    const digest = (cookie: string) => crypto.createHash("sha256").update(cookie.slice("session=".length)).digest("hex");
    const me = (cookie?: string) => apiFetch("/api/auth/me", { cookie });

    it("revokes only the presented session on logout", async () => {
      const [first, second] = [await login(), await login()];

      expect((await apiFetch("/api/auth/logout", { method: "POST", cookie: first })).status).toBe(200);

      expect((await me(first)).status).toBe(401);
      expect((await me(second)).status).toBe(200);
      expect(await testPrisma.session.count({ where: { tokenHash: digest(first) } })).toBe(0);
      // Logging out again with the revoked cookie stays safe.
      expect((await apiFetch("/api/auth/logout", { method: "POST", cookie: first })).status).toBe(200);
    });

    it("rejects writes with a logged-out session and stores nothing", async () => {
      const cookie = await login();
      await apiFetch("/api/auth/logout", { method: "POST", cookie });

      const res = await apiFetch("/api/skills", { method: "POST", body: { skillName: "After logout" }, cookie });

      expect(res.status).toBe(401);
      expect(await testPrisma.skill.count({ where: { skillName: "After logout", user: { email: existing.email } } })).toBe(0);
    });

    it("rejects an expired session, clears its cookie and removes the record", async () => {
      const cookie = await login();
      await testPrisma.session.update({ where: { tokenHash: digest(cookie) }, data: { expiresAt: new Date(Date.now() - 1000) } });

      for (const res of [await me(cookie), await apiFetch("/api/skills", { cookie })]) {
        expect(res.status).toBe(401);
      }
      const res = await me(cookie);
      expect(isSessionCleared(res.setCookie)).toBe(true);
      expect(await testPrisma.session.count({ where: { tokenHash: digest(cookie) } })).toBe(0);
    });

    it("clears the cookie of an unknown session", async () => {
      const forged = `session=${crypto.randomBytes(32).toString("hex")}`;

      for (const res of [await me(forged), await apiFetch("/api/skills", { cookie: forged })]) {
        expect(res.status).toBe(401);
        expect(isSessionCleared(res.setCookie)).toBe(true);
      }
    });

    it("does not let a stale cookie block a fresh login", async () => {
      const stale = await login();
      await apiFetch("/api/auth/logout", { method: "POST", cookie: stale });

      const res = await apiFetch("/api/auth/login", { method: "POST", body: { email: existing.email, password: testPassword }, cookie: stale });
      const fresh = extractSessionCookie(res.setCookie)!;

      expect(res.status).toBe(200);
      expect(fresh).not.toBe(stale);
      expect((await me(fresh)).status).toBe(200);
      expect((await me(stale)).status).toBe(401);
    });
  });

  describe("rejected input (BF-12)", () => {
    it.each(["/api/auth/register", "/api/auth/login"])("returns 400 for malformed JSON on %s", async (path) => {
      const res = await apiFetch(path, { method: "POST", rawBody: "{\"email\":" });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it.each([
      ["a non-string email", (email: string) => ({ email: [email], password: TEST_PASSWORD })],
      ["a non-string password", (email: string) => ({ email, password: 12345678 })],
      ["a non-object body", (email: string) => [email, TEST_PASSWORD]],
    ])("rejects %s on register and login without creating an account", async (_label, bodyFor) => {
      const email = users.track(uniqueEmail("auth-typed"));
      for (const path of ["/api/auth/register", "/api/auth/login"]) {
        const res = await apiFetch(path, { method: "POST", body: bodyFor(email) });
        expect(res.status).toBe(400);
        expect(res.setCookie).toBeNull();
      }
      expect(await testPrisma.user.count({ where: { email } })).toBe(0);
    });

    it("creates one account for concurrent duplicate registrations", async () => {
      const email = users.track(uniqueEmail("auth-race"));

      const results = await Promise.all(Array.from({ length: 4 }, () =>
        apiFetch("/api/auth/register", { method: "POST", body: { email, password: testPassword } })));

      expect(results.map(res => res.status).sort()).toEqual([201, 409, 409, 409]);
      expect(await testPrisma.user.count({ where: { email } })).toBe(1);
    });
  });
});
