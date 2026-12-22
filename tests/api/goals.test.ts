import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createGoal,
  createSkill,
  createUserTracker,
  testPrisma,
} from "../helpers";

type Goal = {
  id: string;
  goalName: string;
  isCompleted: boolean;
  createdAt?: string;
  updatedAt?: string;
  skillId?: string;
};

describe("/api/goals", () => {
  const users = createUserTracker();

  // Each case creates the skills and goals it needs. Only the accounts are
  // shared, so any single case can run on its own.
  let owner: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    owner = await users.create("goals");
    other = await users.create("goals-other");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  describe("pOST /api/skills/:skillId/goals", () => {
    it("returns 401 without authentication", async () => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "Test Goal" },
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 404 when skill does not exist", async () => {
      const res = await apiFetch("/api/skills/nonexistent-skill-id/goals", {
        method: "POST",
        body: { goalName: "Test Goal" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(404);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 404 when skill belongs to another user", async () => {
      const otherSkillId = await createSkill(other.cookie, "Other User Skill");

      const res = await apiFetch(`/api/skills/${otherSkillId}/goals`, {
        method: "POST",
        body: { goalName: "Sneaky Goal" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(404);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 400 when goalName is missing", async () => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 201 and creates goal with valid input", async () => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch<{ goal: Goal }>(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "Complete TypeScript course" },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      expect(res.data.goal).toBeDefined();
      expect(res.data.goal.goalName).toBe("Complete TypeScript course");
      expect(res.data.goal.isCompleted).toBe(false);
      expect(res.data.goal.id).toBeDefined();
    });

    it.each([true, false])("rejects isCompleted=%s in a new goal and stores nothing", async (isCompleted) => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "Prechecked attempt", isCompleted },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field: "isCompleted" });
      expect(await testPrisma.goal.count({ where: { skillId } })).toBe(0);
    });

    it("rejects unknown goal fields", async () => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "Sneaky", rewardXp: 500 },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field: "rewardXp" });
      expect(await testPrisma.goal.count({ where: { skillId } })).toBe(0);
    });

    it("returns stable codes for missing and blank input", async () => {
      const skillId = await createSkill(owner.cookie);

      const blank = await apiFetch(`/api/skills/${skillId}/goals`, { method: "POST", body: { goalName: "   " }, cookie: owner.cookie });
      expect(blank.status).toBe(400);
      expect(blank.data).toMatchObject({ code: "INVALID_INPUT", field: "goalName" });

      const missing = await apiFetch("/api/skills/nonexistent-skill-id/goals", { method: "POST", body: { goalName: "x" }, cookie: owner.cookie });
      expect(missing.data).toMatchObject({ code: "NOT_FOUND" });
    });

    it("creates multiple goals for the same skill", async () => {
      const skillId = await createSkill(owner.cookie);
      const goals = ["Learn generics", "Master utility types", "Study inference"];

      for (const goalName of goals) {
        const res = await apiFetch<{ goal: Goal }>(`/api/skills/${skillId}/goals`, {
          method: "POST",
          body: { goalName },
          cookie: owner.cookie,
        });

        expect(res.status).toBe(201);
        expect(res.data.goal.goalName).toBe(goalName);
      }
    });
  });

  describe("pATCH /api/goals/:goalId", () => {
    type Progress = { level: number; creditedGoals: number; goalsInLevel: number; goalsPerLevel: number; totalSkillXp: number };
    type GoalResult = { goal: Goal & { completedAt: string | null }; progress: Progress; changed: boolean; xpDelta: number };

    function setCompletion(goalId: string, isCompleted: boolean, cookie = owner.cookie) {
      return apiFetch<GoalResult>(`/api/goals/${goalId}`, { method: "PATCH", body: { isCompleted }, cookie });
    }

    async function listedSkill(skillId: string, cookie = owner.cookie) {
      const res = await apiFetch<{ skills: Array<{ id: string; progress: Progress; goals: Goal[] }> }>("/api/skills", { cookie });
      return res.data.skills.find(skill => skill.id === skillId)!;
    }

    function storedGoal(goalId: string) {
      return testPrisma.goal.findUniqueOrThrow({
        where: { id: goalId },
        select: { isCompleted: true, completedAt: true, rewardRank: true, rewardXp: true },
      });
    }

    it("returns 401 without authentication", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch(`/api/goals/${goalId}`, { method: "PATCH", body: { isCompleted: true } });

      expect(res.status).toBe(401);
      expect(res.data).toMatchObject({ code: "UNAUTHORIZED" });
    });

    it("returns 404 when goal does not exist", async () => {
      const res = await setCompletion("nonexistent-goal-id", true);

      expect(res.status).toBe(404);
      expect(res.data).toMatchObject({ code: "NOT_FOUND" });
    });

    it("returns 404 for another user's goal and leaves it unchanged", async () => {
      const otherSkillId = await createSkill(other.cookie, "Other User Skill");
      const otherGoalId = await createGoal(other.cookie, otherSkillId, "Other user goal");

      const res = await setCompletion(otherGoalId, true);

      expect(res.status).toBe(404);
      expect(await storedGoal(otherGoalId)).toMatchObject({ isCompleted: false, rewardXp: null });
      expect((await listedSkill(otherSkillId, other.cookie)).progress.creditedGoals).toBe(0);
    });

    it.each([
      ["no body", undefined],
      ["an empty object", {}],
      ["a string state", { isCompleted: "true" }],
      ["a null state", { isCompleted: null }],
      ["an extra field", { isCompleted: true, archived: true }],
      ["an array", [true]],
      ["a client-supplied reward", { isCompleted: true, rewardXp: 1000 }],
      ["two commands", { isCompleted: true, goalName: "renamed" }],
      ["an unknown command", { rewardXp: 1000 }],
    ])("returns 400 for %s and changes nothing", async (_label, body) => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch(`/api/goals/${goalId}`, { method: "PATCH", body, cookie: owner.cookie });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT" });
      expect(await storedGoal(goalId)).toEqual({ isCompleted: false, completedAt: null, rewardRank: null, rewardXp: null });
    });

    it("completes an open goal once and returns the committed progress", async () => {
      const skillId = await createSkill(owner.cookie, "B skill", "B");
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await setCompletion(goalId, true);

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        goal: { id: goalId, skillId, isCompleted: true },
        progress: { level: 1, creditedGoals: 1, goalsInLevel: 1, goalsPerLevel: 4, totalSkillXp: 50 },
        changed: true,
        xpDelta: 50,
      });
      expect(res.data.goal.completedAt).toEqual(expect.any(String));
      expect(await storedGoal(goalId)).toMatchObject({ isCompleted: true, rewardRank: "B", rewardXp: 50 });

      const repeat = await setCompletion(goalId, true);
      expect(repeat.status).toBe(200);
      expect(repeat.data).toMatchObject({ changed: false, xpDelta: 0, progress: { creditedGoals: 1, totalSkillXp: 50 } });
    });

    it("reopens a completed goal, keeps its dormant reward and ignores a repeated reopen", async () => {
      const skillId = await createSkill(owner.cookie, "C skill", "C");
      const goalId = await createGoal(owner.cookie, skillId);
      await setCompletion(goalId, true);

      const res = await setCompletion(goalId, false);

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        goal: { isCompleted: false, completedAt: null },
        progress: { level: 1, creditedGoals: 0, totalSkillXp: 0 },
        changed: true,
        xpDelta: -25,
      });
      expect(await storedGoal(goalId)).toEqual({ isCompleted: false, completedAt: null, rewardRank: "C", rewardXp: 25 });

      const repeat = await setCompletion(goalId, false);
      expect(repeat.data).toMatchObject({ changed: false, xpDelta: 0 });
    });

    it("crosses a level boundary in both directions without touching another skill", async () => {
      const skillId = await createSkill(owner.cookie, "Boundary", "B");
      const otherSkillId = await createSkill(owner.cookie, "Untouched", "B");
      const untouchedGoalId = await createGoal(owner.cookie, otherSkillId);
      await setCompletion(untouchedGoalId, true);
      const goalIds = [];
      for (let i = 0; i < 4; i++)
        goalIds.push(await createGoal(owner.cookie, skillId, `goal ${i}`));

      for (const goalId of goalIds.slice(0, 3))
        await setCompletion(goalId, true);
      const fourth = await setCompletion(goalIds[3], true);
      expect(fourth.data.progress).toEqual({ level: 2, creditedGoals: 4, goalsInLevel: 0, goalsPerLevel: 4, totalSkillXp: 200, archivedCredits: 0 });

      const reopened = await setCompletion(goalIds[3], false);
      expect(reopened.data.progress).toMatchObject({ level: 1, goalsInLevel: 3, totalSkillXp: 150 });

      const again = await setCompletion(goalIds[3], true);
      expect(again.data.progress).toMatchObject({ level: 2, goalsInLevel: 0, totalSkillXp: 200 });

      expect((await listedSkill(skillId)).progress).toEqual(again.data.progress);
      expect((await listedSkill(otherSkillId)).progress).toMatchObject({ level: 1, creditedGoals: 1, totalSkillXp: 50 });
    });

    it("restores the frozen reward after a rank change and pays new goals the new rate", async () => {
      const skillId = await createSkill(owner.cookie, "Rank change", "B");
      const goalId = await createGoal(owner.cookie, skillId, "first");
      await setCompletion(goalId, true);

      const edit = await apiFetch(`/api/skills/${skillId}`, { method: "PATCH", body: { rank: "S" }, cookie: owner.cookie });
      expect(edit.status).toBe(200);

      expect((await setCompletion(goalId, false)).data.xpDelta).toBe(-50);
      expect((await setCompletion(goalId, true)).data.xpDelta).toBe(50);
      const newGoalId = await createGoal(owner.cookie, skillId, "second");
      const res = await setCompletion(newGoalId, true);

      expect(res.data).toMatchObject({ xpDelta: 100, progress: { creditedGoals: 2, totalSkillXp: 150 } });
      expect(await storedGoal(goalId)).toMatchObject({ rewardRank: "B", rewardXp: 50 });
    });

    it("grants one reward for concurrent duplicate completions", async () => {
      const skillId = await createSkill(owner.cookie, "Duplicates", "A");
      const goalId = await createGoal(owner.cookie, skillId);

      const results = await Promise.all(Array.from({ length: 5 }, () => setCompletion(goalId, true)));

      expect(results.map(r => r.status)).toEqual([200, 200, 200, 200, 200]);
      expect(results.filter(r => r.data.changed)).toHaveLength(1);
      expect(results.reduce((sum, r) => sum + r.data.xpDelta, 0)).toBe(75);
      expect((await listedSkill(skillId)).progress).toMatchObject({ creditedGoals: 1, totalSkillXp: 75 });
    });

    it("serializes changes on the skill row lock", async () => {
      const skillId = await createSkill(owner.cookie, "Locked", "B");
      const goalId = await createGoal(owner.cookie, skillId);

      // Hold the skill row lock from outside the application.
      let release!: () => void;
      let locked!: () => void;
      const releaseSignal = new Promise<void>(resolve => (release = resolve));
      const lockedSignal = new Promise<void>(resolve => (locked = resolve));
      const holder = testPrisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Skill" WHERE id = ${skillId} FOR UPDATE`;
        locked();
        await releaseSignal;
      }, { timeout: 20_000 });
      await lockedSignal;

      let settled = false;
      const pending = Promise.all(Array.from({ length: 3 }, () => setCompletion(goalId, true)))
        .finally(() => (settled = true));
      await new Promise(resolve => setTimeout(resolve, 750));
      expect(settled).toBe(false);
      expect(await storedGoal(goalId)).toMatchObject({ isCompleted: false });

      release();
      await holder;
      const results = await pending;
      expect(results.filter(r => r.data.changed)).toHaveLength(1);
      expect((await listedSkill(skillId)).progress).toMatchObject({ creditedGoals: 1, totalSkillXp: 50 });
    });

    it("keeps every concurrent completion of different goals on one skill", async () => {
      const skillId = await createSkill(owner.cookie, "Concurrent", "C");
      const goalIds = [];
      for (let i = 0; i < 4; i++)
        goalIds.push(await createGoal(owner.cookie, skillId, `goal ${i}`));

      const results = await Promise.all(goalIds.map(goalId => setCompletion(goalId, true)));

      expect(results.every(r => r.status === 200 && r.data.changed)).toBe(true);
      expect((await listedSkill(skillId)).progress).toEqual({ level: 2, creditedGoals: 4, goalsInLevel: 0, goalsPerLevel: 4, totalSkillXp: 100, archivedCredits: 0 });
    });

    it("leaves the goal and its skill unchanged when the write fails", async () => {
      const skillId = await createSkill(owner.cookie, "Failure", "B");
      const goalId = await createGoal(owner.cookie, skillId);
      const fn = `fail_${goalId}`;

      // Force a database failure for this goal only.
      await testPrisma.$executeRawUnsafe(`
        CREATE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'forced failure'; END $$`);
      await testPrisma.$executeRawUnsafe(`
        CREATE TRIGGER "${fn}" BEFORE UPDATE ON "Goal"
        FOR EACH ROW WHEN (OLD.id = '${goalId}') EXECUTE FUNCTION "${fn}"()`);
      try {
        const res = await setCompletion(goalId, true);
        expect(res.status).toBe(500);
        expect(res.data).toMatchObject({ code: "INTERNAL_ERROR" });
      }
      finally {
        await testPrisma.$executeRawUnsafe(`DROP TRIGGER "${fn}" ON "Goal"`);
        await testPrisma.$executeRawUnsafe(`DROP FUNCTION "${fn}"()`);
      }

      expect(await storedGoal(goalId)).toEqual({ isCompleted: false, completedAt: null, rewardRank: null, rewardXp: null });
      expect((await listedSkill(skillId)).progress).toMatchObject({ creditedGoals: 0, totalSkillXp: 0 });
    });
  });

  describe("goals appear in skills list", () => {
    it("gET /api/skills returns skills with their goals", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch<{
        skills: Array<{ id: string; goals: Goal[] }>;
      }>("/api/skills", {
        method: "GET",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(200);

      const skill = res.data.skills.find(s => s.id === skillId);
      expect(skill).toBeDefined();
      expect(skill!.goals.map(g => g.id)).toEqual([goalId]);
    });
  });
});
