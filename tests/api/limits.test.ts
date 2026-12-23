import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import { DESCRIPTION_MAX, DRAFT_GOALS_MAX, GOAL_NAME_MAX, REQUEST_BODY_MAX_BYTES, SKILL_NAME_MAX } from "../../src/entities/skill/limits";
import { apiFetch, createGoal, createSkill, createUserTracker, testPrisma } from "../helpers";

// BF-16 (SEC-04): server-side limits for text, draft size and body size.
// Every rejection must leave the account's data unchanged.
describe("input limits (BF-16)", () => {
  const users = createUserTracker();
  let owner: TestUser;
  let skillId: string;
  let goalId: string;

  const snapshot = async () => ({
    skills: await testPrisma.skill.findMany({ where: { user: { email: owner.email } }, orderBy: { id: "asc" } }),
    goals: await testPrisma.goal.findMany({ where: { user: { email: owner.email } }, orderBy: { id: "asc" } }),
  });

  const goals = (count: number, name = (i: number) => `Goal ${i}`) =>
    Array.from({ length: count }, (_, i) => ({ goalName: name(i) }));

  beforeAll(async () => {
    owner = await users.create("limits");
    skillId = await createSkill(owner.cookie, "Limits");
    goalId = await createGoal(owner.cookie, skillId, "Original");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  async function expectRejected(path: string, method: "POST" | "PATCH", body: unknown, field: string) {
    const before = await snapshot();
    const res = await apiFetch<{ code: string; field: string; error: string }>(path, { method, body, cookie: owner.cookie });
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ code: "INVALID_INPUT", field });
    expect(await snapshot()).toEqual(before);
    return res.data.error;
  }

  describe("pOST /api/skills", () => {
    it("accepts values at every limit, counting length after trimming", async () => {
      const res = await apiFetch<{ skill: { skillName: string; description: string; goals: unknown[] } }>("/api/skills", {
        method: "POST",
        cookie: owner.cookie,
        body: {
          skillName: `  ${"s".repeat(SKILL_NAME_MAX)}  `,
          description: "d".repeat(DESCRIPTION_MAX),
          goals: goals(DRAFT_GOALS_MAX, () => "g".repeat(GOAL_NAME_MAX)),
        },
      });
      expect(res.status).toBe(201);
      expect(res.data.skill.skillName).toBe("s".repeat(SKILL_NAME_MAX));
      expect(res.data.skill.goals).toHaveLength(DRAFT_GOALS_MAX);
    });

    it("rejects a skill name over the limit", async () => {
      const error = await expectRejected("/api/skills", "POST", { skillName: "s".repeat(SKILL_NAME_MAX + 1) }, "skillName");
      expect(error).toBe(`Skill name must be at most ${SKILL_NAME_MAX} characters`);
    });

    it("rejects a description over the limit", async () => {
      await expectRejected("/api/skills", "POST", { skillName: "Long", description: "d".repeat(DESCRIPTION_MAX + 1) }, "description");
    });

    it("rejects a draft with too many goals and stores none of it", async () => {
      await expectRejected("/api/skills", "POST", { skillName: "Many", goals: goals(DRAFT_GOALS_MAX + 1) }, "goals");
    });

    it("rejects a draft goal name over the limit by its position", async () => {
      const draft = goals(3);
      draft[1].goalName = "g".repeat(GOAL_NAME_MAX + 1);
      await expectRejected("/api/skills", "POST", { skillName: "Draft", goals: draft }, "goals[1].goalName");
    });

    it("accepts the largest valid draft even when every character is escaped", async () => {
      const escaped = (length: number) => "\u0001".repeat(length);
      const body = {
        skillName: escaped(SKILL_NAME_MAX),
        description: escaped(DESCRIPTION_MAX),
        rank: "B",
        goals: goals(DRAFT_GOALS_MAX, () => escaped(GOAL_NAME_MAX)),
      };
      expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(REQUEST_BODY_MAX_BYTES);
      const res = await apiFetch("/api/skills", { method: "POST", body, cookie: owner.cookie });
      expect(res.status).toBe(201);
    });
  });

  describe("pATCH and goal creation", () => {
    it("rejects a skill rename over the limit", async () => {
      await expectRejected(`/api/skills/${skillId}`, "PATCH", { skillName: "s".repeat(SKILL_NAME_MAX + 1) }, "skillName");
    });

    it("rejects a skill description over the limit", async () => {
      await expectRejected(`/api/skills/${skillId}`, "PATCH", { description: "d".repeat(DESCRIPTION_MAX + 1) }, "description");
    });

    it("rejects a new goal name over the limit", async () => {
      await expectRejected(`/api/skills/${skillId}/goals`, "POST", { goalName: "g".repeat(GOAL_NAME_MAX + 1) }, "goalName");
    });

    it("rejects a goal rename over the limit", async () => {
      await expectRejected(`/api/goals/${goalId}`, "PATCH", { goalName: "g".repeat(GOAL_NAME_MAX + 1) }, "goalName");
    });

    it("accepts names at the limit", async () => {
      expect((await apiFetch(`/api/skills/${skillId}`, { method: "PATCH", body: { skillName: "s".repeat(SKILL_NAME_MAX) }, cookie: owner.cookie })).status).toBe(200);
      expect((await apiFetch(`/api/goals/${goalId}`, { method: "PATCH", body: { goalName: "g".repeat(GOAL_NAME_MAX) }, cookie: owner.cookie })).status).toBe(200);
    });
  });

  describe("request body size", () => {
    it("rejects a body over the limit with 413 before the handler", async () => {
      const before = await snapshot();
      const padding = " ".repeat(REQUEST_BODY_MAX_BYTES);
      for (const [path, method] of [["/api/skills", "POST"], [`/api/skills/${skillId}`, "PATCH"], [`/api/goals/${goalId}`, "PATCH"], ["/api/auth/login", "POST"]] as const) {
        const res = await apiFetch(path, { method, rawBody: `{"skillName":"Big"}${padding}`, cookie: owner.cookie });
        expect(res.status, path).toBe(413);
        expect(res.data, path).toEqual({ error: `Request body must be at most ${REQUEST_BODY_MAX_BYTES} bytes`, code: "PAYLOAD_TOO_LARGE" });
      }
      expect(await snapshot()).toEqual(before);
    });

    it("accepts a body exactly at the limit", async () => {
      const json = `{"skillName":"Exact"}`;
      const res = await apiFetch("/api/skills", { method: "POST", rawBody: json + " ".repeat(REQUEST_BODY_MAX_BYTES - json.length), cookie: owner.cookie });
      expect(res.status).toBe(201);
    });
  });
});
