import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createGoal,
  createSkill,
  createUserTracker,
  testPrisma,
} from "../helpers";

type Skill = {
  id: string;
  skillName: string;
  description: string | null;
  rank: string;
  progress: { level: number; creditedGoals: number; goalsInLevel: number; goalsPerLevel: number; totalSkillXp: number };
  createdAt: string;
  goals?: Array<{ id: string; goalName: string; isCompleted: boolean }>;
};

describe("/api/skills", () => {
  const users = createUserTracker();
  let owner: TestUser;

  beforeAll(async () => {
    owner = await users.create("skills");
  });

  afterAll(async () => {
    await users.cleanup();
  });
  describe("gET /api/skills", () => {
    it("returns 401 without authentication", async () => {
      const res = await apiFetch("/api/skills", { method: "GET" });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 200 with empty skills array for new user", async () => {
      const fresh = await users.create("skills-empty");

      const res = await apiFetch<{ skills: Skill[] }>("/api/skills", {
        method: "GET",
        cookie: fresh.cookie,
      });

      expect(res.status).toBe(200);
      expect(res.data.skills).toEqual([]);
    });
  });

  describe("pOST /api/skills", () => {
    it("returns 401 without authentication", async () => {
      const res = await apiFetch("/api/skills", {
        method: "POST",
        body: { skillName: "Test Skill" },
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 400 when skillName is missing", async () => {
      const res = await apiFetch("/api/skills", {
        method: "POST",
        body: { skillName: "" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 400 for invalid rank", async () => {
      const res = await apiFetch("/api/skills", {
        method: "POST",
        body: { skillName: "Test Skill", rank: "INVALID" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 201 and creates skill with valid input", async () => {
      const res = await apiFetch<{ skill: Skill }>("/api/skills", {
        method: "POST",
        body: {
          skillName: "TypeScript Mastery",
          description: "Learn advanced TypeScript",
          rank: "A",
        },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      expect(res.data.skill).toBeDefined();
      expect(res.data.skill.skillName).toBe("TypeScript Mastery");
      expect(res.data.skill.description).toBe("Learn advanced TypeScript");
      expect(res.data.skill.rank).toBe("A");
      expect(res.data.skill.progress).toEqual({ level: 1, creditedGoals: 0, goalsInLevel: 0, goalsPerLevel: 4, totalSkillXp: 0, archivedCredits: 0 });
      expect(res.data.skill.goals).toEqual([]);
      expect(res.data.skill).not.toHaveProperty("currentXp");
    });

    it("returns 201 with default rank B when not specified", async () => {
      const res = await apiFetch<{ skill: Skill }>("/api/skills", {
        method: "POST",
        body: { skillName: "Default Rank Skill" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      expect(res.data.skill.rank).toBe("B");
    });

    it("accepts all valid ranks (S, A, B, C)", async () => {
      const ranks = ["S", "A", "B", "C"];

      for (const rank of ranks) {
        const res = await apiFetch<{ skill: Skill }>("/api/skills", {
          method: "POST",
          body: { skillName: `Skill with rank ${rank}`, rank },
          cookie: owner.cookie,
        });

        expect(res.status).toBe(201);
        expect(res.data.skill.rank).toBe(rank);
      }
    });
  });

  describe("pOST /api/skills with initial goals (BF-08)", () => {
    const storedSkills = (skillName: string) =>
      testPrisma.skill.count({ where: { skillName, user: { email: owner.email } } });

    it("saves the skill and its goals together, open and in draft order", async () => {
      const goalNames = ["First", "Second", "Third", "Fourth", "Fifth"];
      type GoalView = { id: string; goalName: string; isCompleted: boolean; skillId: string; completedAt: string | null };
      const res = await apiFetch<{ skill: Omit<Skill, "goals"> & { goals: GoalView[] } }>("/api/skills", {
        method: "POST",
        body: { skillName: "Nested", rank: "A", goals: goalNames.map(goalName => ({ goalName: `  ${goalName} ` })) },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      const { skill } = res.data;
      expect(skill.goals.map(goal => goal.goalName)).toEqual(goalNames);
      expect(skill.goals.every(goal => goal.id && goal.skillId === skill.id && !goal.isCompleted && goal.completedAt === null)).toBe(true);
      expect(skill.progress).toEqual({ level: 1, creditedGoals: 0, goalsInLevel: 0, goalsPerLevel: 4, totalSkillXp: 0, archivedCredits: 0 });

      const list = await apiFetch<{ skills: Skill[] }>("/api/skills", { cookie: owner.cookie });
      const listed = list.data.skills.find(s => s.id === skill.id);
      expect(listed?.goals?.map(goal => goal.id)).toEqual(skill.goals.map(goal => goal.id));
    });

    it("accepts an empty goals array", async () => {
      const res = await apiFetch<{ skill: Skill }>("/api/skills", {
        method: "POST",
        body: { skillName: "No goals", goals: [] },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      expect(res.data.skill.goals).toEqual([]);
    });

    it.each([
      ["a blank goal name", [{ goalName: "ok" }, { goalName: "  " }], "goals[1].goalName"],
      ["a missing goal name", [{ goalName: "ok" }, {}], "goals[1].goalName"],
      ["a non-string goal name", [{ goalName: 42 }], "goals[0].goalName"],
      ["a prechecked goal", [{ goalName: "ok" }, { goalName: "done", isCompleted: true }], "goals[1].isCompleted"],
      ["an unknown goal field", [{ goalName: "ok", rewardXp: 100 }], "goals[0].rewardXp"],
      ["a non-object goal", ["just a string"], "goals[0]"],
      ["goals that are not an array", { goalName: "ok" }, "goals"],
    ])("rejects %s, identifies the field and stores nothing", async (_case, goals, field) => {
      // Unique and within the 20-character skill name limit (BF-16).
      const skillName = `Draft ${Math.random().toString(36).slice(2, 10)}`;
      const res = await apiFetch("/api/skills", {
        method: "POST",
        body: { skillName, goals },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field });
      expect(await storedSkills(skillName)).toBe(0);
    });

    it("reports invalid skill fields with codes", async () => {
      const blank = await apiFetch("/api/skills", { method: "POST", body: { skillName: " " }, cookie: owner.cookie });
      expect(blank.data).toMatchObject({ code: "INVALID_INPUT", field: "skillName" });

      const rank = await apiFetch("/api/skills", { method: "POST", body: { skillName: "Bad rank", rank: "Z" }, cookie: owner.cookie });
      expect(rank.data).toMatchObject({ code: "INVALID_INPUT", field: "rank" });
    });

    // BF-12: typed fields are no longer coerced, and fields the server owns are rejected.
    it.each([
      ["a numeric skill name", { skillName: 42 }, "skillName"],
      ["an object description", { skillName: "Typed", description: { text: "x" } }, "description"],
      ["a numeric rank", { skillName: "Typed", rank: 5 }, "rank"],
      ["a client owner ID", { skillName: "Typed", userId: "someone-else" }, "userId"],
      ["client progress", { skillName: "Typed", level: 9 }, "level"],
      ["a non-object body", ["Typed"], ""],
    ])("rejects %s and stores nothing", async (_case, body, field) => {
      const before = await testPrisma.skill.count({ where: { user: { email: owner.email } } });

      const res = await apiFetch("/api/skills", { method: "POST", body, cookie: owner.cookie });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT" });
      if (field)
        expect(res.data).toMatchObject({ field });
      expect(await testPrisma.skill.count({ where: { user: { email: owner.email } } })).toBe(before);
    });

    it("still accepts a null description and a null or lowercase rank", async () => {
      const res = await apiFetch<{ skill: Skill }>("/api/skills", {
        method: "POST",
        body: { skillName: "Nullable", description: null, rank: null },
        cookie: owner.cookie,
      });
      expect(res.status).toBe(201);
      expect(res.data.skill).toMatchObject({ description: null, rank: "B" });

      const lower = await apiFetch<{ skill: Skill }>("/api/skills", { method: "POST", body: { skillName: "Lower", rank: "s" }, cookie: owner.cookie });
      expect(lower.data.skill.rank).toBe("S");
    });

    it("rolls back the skill and earlier goals when a goal write fails", async () => {
      const marker = `fail_${Date.now()}`;
      const skillName = `Rollback ${marker.slice(-8)}`;

      // Force a database failure on the third goal insert only.
      await testPrisma.$executeRawUnsafe(`
        CREATE FUNCTION "${marker}"() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'forced failure'; END $$`);
      await testPrisma.$executeRawUnsafe(`
        CREATE TRIGGER "${marker}" BEFORE INSERT ON "Goal"
        FOR EACH ROW WHEN (NEW."goalName" = '${marker}') EXECUTE FUNCTION "${marker}"()`);
      try {
        const res = await apiFetch("/api/skills", {
          method: "POST",
          body: { skillName, goals: [{ goalName: "saved first" }, { goalName: "saved second" }, { goalName: marker }] },
          cookie: owner.cookie,
        });
        expect(res.status).toBe(500);
        expect(res.data).toMatchObject({ code: "INTERNAL_ERROR" });
      }
      finally {
        await testPrisma.$executeRawUnsafe(`DROP TRIGGER "${marker}" ON "Goal"`);
        await testPrisma.$executeRawUnsafe(`DROP FUNCTION "${marker}"()`);
      }

      expect(await storedSkills(skillName)).toBe(0);
      expect(await testPrisma.goal.count({ where: { goalName: { in: ["saved first", "saved second"] }, user: { email: owner.email } } })).toBe(0);

      // A retry of the same draft then saves exactly one skill.
      const retry = await apiFetch("/api/skills", {
        method: "POST",
        body: { skillName, goals: [{ goalName: "saved first" }, { goalName: "saved second" }, { goalName: marker }] },
        cookie: owner.cookie,
      });
      expect(retry.status).toBe(201);
      expect(await storedSkills(skillName)).toBe(1);
    });
  });

  describe("gET /api/skills (after creating skills)", () => {
    it("returns created skills with nested goals", async () => {
      const skillId = await createSkill(owner.cookie, "Listed skill");
      const goalId = await createGoal(owner.cookie, skillId, "Listed goal");

      const res = await apiFetch<{ skills: Skill[] }>("/api/skills", {
        method: "GET",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(200);

      // Each skill should have goals array (empty or not)
      for (const skill of res.data.skills) {
        expect(skill).toHaveProperty("goals");
        expect(Array.isArray(skill.goals)).toBe(true);
      }

      const listed = res.data.skills.find(s => s.id === skillId);
      expect(listed?.goals?.map(g => g.id)).toEqual([goalId]);
      expect(listed?.progress).toMatchObject({ level: 1, creditedGoals: 0, totalSkillXp: 0 });
      expect(listed).not.toHaveProperty("level");
    });
  });
});
