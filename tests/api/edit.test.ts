/** BF-09: editing skills and renaming goals. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import { apiFetch, createGoal, createSkill, createUserTracker, testPrisma } from "../helpers";

type Progress = { level: number; creditedGoals: number; goalsInLevel: number; goalsPerLevel: number; totalSkillXp: number };
type SkillView = { id: string; skillName: string; description: string | null; rank: string; progress: Progress; goals: Array<{ id: string; goalName: string; isCompleted: boolean }> };
type GoalResult = { goal: { id: string; goalName: string; isCompleted: boolean }; progress: Progress; changed: boolean; xpDelta: number };

describe("editing skills and goals (BF-09)", () => {
  const users = createUserTracker();
  let owner: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    owner = await users.create("edit");
    other = await users.create("edit-other");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  const editSkill = (skillId: string, body: unknown, cookie = owner.cookie) =>
    apiFetch<{ skill: SkillView; changed: boolean }>(`/api/skills/${skillId}`, { method: "PATCH", body, cookie });
  const patchGoal = (goalId: string, body: unknown, cookie = owner.cookie) =>
    apiFetch<GoalResult>(`/api/goals/${goalId}`, { method: "PATCH", body, cookie });
  const storedSkill = (skillId: string) =>
    testPrisma.skill.findUniqueOrThrow({ where: { id: skillId }, select: { skillName: true, description: true, rank: true } });

  describe("pATCH /api/skills/:skillId", () => {
    it("returns 401 without authentication", async () => {
      const skillId = await createSkill(owner.cookie);
      const res = await apiFetch(`/api/skills/${skillId}`, { method: "PATCH", body: { skillName: "x" } });
      expect(res.status).toBe(401);
    });

    it("returns 404 for a missing or foreign skill and leaves it unchanged", async () => {
      const foreignId = await createSkill(other.cookie, "Foreign");

      expect((await editSkill("missing-skill", { skillName: "x" })).data).toMatchObject({ code: "NOT_FOUND" });
      const res = await editSkill(foreignId, { skillName: "Taken over" });
      expect(res.status).toBe(404);
      expect(await storedSkill(foreignId)).toMatchObject({ skillName: "Foreign" });
    });

    it.each([
      ["a non-object body", [1], ""],
      ["an empty patch", {}, ""],
      ["an unknown field", { skillName: "ok", level: 9 }, "level"],
      ["a blank name", { skillName: "  " }, "skillName"],
      ["a non-string name", { skillName: 5 }, "skillName"],
      ["an invalid rank", { rank: "Z" }, "rank"],
      ["a non-string description", { description: 3 }, "description"],
    ])("rejects %s and changes nothing", async (_case, body, field) => {
      const skillId = await createSkill(owner.cookie, "Unchanged", "B");

      const res = await editSkill(skillId, body);

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT" });
      if (field)
        expect(res.data).toMatchObject({ field });
      expect(await storedSkill(skillId)).toEqual({ skillName: "Unchanged", description: null, rank: "B" });
    });

    it("applies edits, keeps omitted fields and reports unchanged repeats", async () => {
      const skillId = await createSkill(owner.cookie, "Networking", "B");
      await editSkill(skillId, { description: "Read captures" });

      const res = await editSkill(skillId, { skillName: "  Networks ", rank: "a" });
      expect(res.status).toBe(200);
      expect(res.data.changed).toBe(true);
      expect(res.data.skill).toMatchObject({ id: skillId, skillName: "Networks", description: "Read captures", rank: "A" });

      const repeat = await editSkill(skillId, { skillName: "Networks", rank: "A" });
      expect(repeat.data.changed).toBe(false);

      const cleared = await editSkill(skillId, { description: "   " });
      expect(cleared.data.skill.description).toBeNull();
      expect(await storedSkill(skillId)).toEqual({ skillName: "Networks", description: null, rank: "A" });
    });

    it("changes only future awards when the rank changes", async () => {
      const skillId = await createSkill(owner.cookie, "Rank edit", "B");
      const first = await createGoal(owner.cookie, skillId, "first");
      const second = await createGoal(owner.cookie, skillId, "second");
      await patchGoal(first, { isCompleted: true });

      const edit = await editSkill(skillId, { rank: "S" });
      expect(edit.data.skill.progress).toMatchObject({ creditedGoals: 1, totalSkillXp: 50 });

      expect((await patchGoal(second, { isCompleted: true })).data.xpDelta).toBe(100);
      await patchGoal(first, { isCompleted: false });
      const again = await patchGoal(first, { isCompleted: true });
      expect(again.data).toMatchObject({ xpDelta: 50, progress: { creditedGoals: 2, totalSkillXp: 150 } });

      const list = await apiFetch<{ skills: SkillView[] }>("/api/skills", { cookie: owner.cookie });
      expect(list.data.skills.find(s => s.id === skillId)?.progress).toMatchObject({ totalSkillXp: 150 });
    });

    it("returns 409 for an archived skill", async () => {
      const skillId = await createSkill(owner.cookie, "Archived", "B");
      await testPrisma.skill.update({ where: { id: skillId }, data: { archivedAt: new Date() } });

      const res = await editSkill(skillId, { skillName: "Edited" });

      expect(res.status).toBe(409);
      expect(res.data).toMatchObject({ code: "ARCHIVED_RESOURCE" });
      expect(await storedSkill(skillId)).toMatchObject({ skillName: "Archived" });
    });
  });

  describe("pATCH /api/goals/:goalId with goalName", () => {
    it("renames a completed goal without changing its credit", async () => {
      const skillId = await createSkill(owner.cookie, "Rename", "C");
      const goalId = await createGoal(owner.cookie, skillId, "old name");
      await patchGoal(goalId, { isCompleted: true });

      const res = await patchGoal(goalId, { goalName: "  new name " });

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        goal: { id: goalId, goalName: "new name", isCompleted: true },
        changed: true,
        xpDelta: 0,
        progress: { creditedGoals: 1, totalSkillXp: 25 },
      });
      expect((await patchGoal(goalId, { goalName: "new name" })).data).toMatchObject({ changed: false, xpDelta: 0 });
    });

    it("rejects a blank name", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId, "kept");

      const res = await patchGoal(goalId, { goalName: " " });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field: "goalName" });
      expect((await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId } })).goalName).toBe("kept");
    });

    it("returns 404 for another user's goal", async () => {
      const skillId = await createSkill(other.cookie);
      const goalId = await createGoal(other.cookie, skillId, "theirs");

      expect((await patchGoal(goalId, { goalName: "mine" })).status).toBe(404);
      expect((await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId } })).goalName).toBe("theirs");
    });
  });
});
