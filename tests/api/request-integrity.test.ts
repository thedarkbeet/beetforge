import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createGoal,
  createSkill,
  createUserTracker,
  extractSessionCookie,
  TEST_PASSWORD,
  testPrisma,
  uniqueEmail,
} from "../helpers";

// BF-14 (SEC-03): writes need a trusted Origin and a JSON body, checked in the
// proxy before any handler runs. Every rejection must leave data unchanged.
describe("request integrity (BF-14)", () => {
  const users = createUserTracker();
  let owner: TestUser;
  let skillId: string;
  let goalId: string;

  const snapshot = async () => ({
    skills: await testPrisma.skill.findMany({ where: { user: { email: owner.email } }, orderBy: { id: "asc" } }),
    goals: await testPrisma.goal.findMany({ where: { user: { email: owner.email } }, orderBy: { id: "asc" } }),
    sessions: await testPrisma.session.count({ where: { user: { email: owner.email } } }),
  });

  beforeAll(async () => {
    owner = await users.create("integrity");
    skillId = await createSkill(owner.cookie, "Integrity");
    goalId = await createGoal(owner.cookie, skillId, "Stay intact");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  const writes = () => [
    { label: "POST /api/skills", path: "/api/skills", method: "POST" as const, body: { skillName: "Forged" } },
    { label: "POST goals", path: `/api/skills/${skillId}/goals`, method: "POST" as const, body: { goalName: "Forged" } },
    { label: "PATCH skill", path: `/api/skills/${skillId}`, method: "PATCH" as const, body: { archived: true } },
    { label: "PATCH goal", path: `/api/goals/${goalId}`, method: "PATCH" as const, body: { isCompleted: true } },
    { label: "POST logout", path: "/api/auth/logout", method: "POST" as const, body: undefined },
  ];

  describe("origin", () => {
    for (const origin of ["https://evil.example", "null", null]) {
      it(`rejects every write from origin ${origin ?? "(missing)"} with 403 and no change`, async () => {
        const before = await snapshot();
        for (const write of writes()) {
          const res = await apiFetch(write.path, { method: write.method, body: write.body, cookie: owner.cookie, origin });
          expect(res.status, write.label).toBe(403);
          expect(res.data, write.label).toEqual({ error: "Request origin is not allowed", code: "FORBIDDEN_ORIGIN" });
          expect(res.headers.get("cache-control"), write.label).toBe("private, no-store");
        }
        expect(await snapshot()).toEqual(before);
      });
    }

    it("rejects an origin that differs only in port or scheme", async () => {
      const own = new URL(inject("baseUrl"));
      const before = await snapshot();
      for (const origin of [`http://${own.hostname}:1`, `https://${own.host}`]) {
        const res = await apiFetch("/api/skills", { method: "POST", body: { skillName: "Forged" }, cookie: owner.cookie, origin });
        expect(res.status, origin).toBe(403);
      }
      expect(await snapshot()).toEqual(before);
    });

    it("rejects cross-origin login without issuing a session", async () => {
      const before = await snapshot();
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email: owner.email, password: TEST_PASSWORD },
        origin: "https://evil.example",
      });
      expect(res.status).toBe(403);
      expect(extractSessionCookie(res.setCookie)).toBeNull();
      expect(await snapshot()).toEqual(before);
    });

    it("rejects cross-origin registration without creating an account", async () => {
      const email = users.track(uniqueEmail("integrity-register"));
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: { email, password: TEST_PASSWORD },
        origin: "https://evil.example",
      });
      expect(res.status).toBe(403);
      expect(await testPrisma.user.count({ where: { email } })).toBe(0);
    });

    it("keeps the session valid after a rejected cross-origin logout", async () => {
      await apiFetch("/api/auth/logout", { method: "POST", cookie: owner.cookie, origin: "https://evil.example" });
      const me = await apiFetch("/api/auth/me", { cookie: owner.cookie });
      expect(me.status).toBe(200);
    });

    it("does not restrict reads", async () => {
      const res = await apiFetch("/api/skills", { cookie: owner.cookie, headers: { Origin: "https://evil.example" } });
      expect(res.status).toBe(200);
    });
  });

  describe("content type", () => {
    for (const contentType of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", null]) {
      it(`rejects a write body sent as ${contentType ?? "(no content type)"} with 415 and no change`, async () => {
        const before = await snapshot();
        for (const write of writes().filter(w => w.body)) {
          const res = await apiFetch(write.path, { method: write.method, body: write.body, cookie: owner.cookie, contentType });
          expect(res.status, write.label).toBe(415);
          expect(res.data, write.label).toEqual({ error: "Send the request body as application/json", code: "UNSUPPORTED_MEDIA_TYPE" });
        }
        expect(await snapshot()).toEqual(before);
      });
    }

    it("rejects a non-JSON login body without issuing a session", async () => {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        rawBody: `email=${encodeURIComponent(owner.email)}&password=${TEST_PASSWORD}`,
        contentType: "application/x-www-form-urlencoded",
      });
      expect(res.status).toBe(415);
      expect(extractSessionCookie(res.setCookie)).toBeNull();
    });

    it("accepts JSON with a charset parameter", async () => {
      const res = await apiFetch(`/api/goals/${goalId}`, {
        method: "PATCH",
        body: { goalName: "Stay intact" },
        cookie: owner.cookie,
        contentType: "application/json; charset=utf-8",
      });
      expect(res.status).toBe(200);
    });

    it("allows a same-origin write without a body", async () => {
      const second = await users.create("integrity-logout");
      const res = await apiFetch("/api/auth/logout", { method: "POST", cookie: second.cookie });
      expect(res.status).toBe(200);
      expect((await apiFetch("/api/auth/me", { cookie: second.cookie })).status).toBe(401);
    });
  });
});
