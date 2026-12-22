/** BF-10: archiving and restoring goals and skills without losing credit. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import { apiFetch, createGoal, createSkill, createUserTracker, testPrisma } from "../helpers";

type Progress = { level: number; creditedGoals: number; goalsInLevel: number; goalsPerLevel: number; totalSkillXp: number; archivedCredits: number };
type GoalView = { id: string; goalName: string; isCompleted: boolean; archivedAt: string | null };
type SkillView = { id: string; skillName: string; archivedAt: string | null; progress: Progress; goals: GoalView[] };
type GoalResult = { goal: GoalView; progress: Progress; changed: boolean; xpDelta: number };

describe("archive and restore (BF-10)", () => {
  const users = createUserTracker();
  let owner: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    owner = await users.create("archive");
    other = await users.create("archive-other");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  const patchGoal = (goalId: string, body: unknown, cookie = owner.cookie) =>
    apiFetch<GoalResult>(`/api/goals/${goalId}`, { method: "PATCH", body, cookie });
  const patchSkill = (skillId: string, body: unknown, cookie = owner.cookie) =>
    apiFetch<{ skill: SkillView; changed: boolean }>(`/api/skills/${skillId}`, { method: "PATCH", body, cookie });
  const list = async (scope?: string, cookie = owner.cookie) =>
    (await apiFetch<{ skills: SkillView[] }>(`/api/skills${scope ? `?scope=${scope}` : ""}`, { cookie })).data.skills;
  const listed = async (skillId: string, scope = "all") => (await list(scope)).find(skill => skill.id === skillId);

  async function skillWithGoals(rank: "S" | "A" | "B" | "C", goals: Array<{ done?: boolean; archived?: boolean }>) {
    const skillId = await createSkill(owner.cookie, `${rank} skill`, rank);
    const goalIds: string[] = [];
    for (const [i, goal] of goals.entries()) {
      const goalId = await createGoal(owner.cookie, skillId, `goal ${i}`);
      if (goal.done)
        await patchGoal(goalId, { isCompleted: true });
      if (goal.archived)
        await patchGoal(goalId, { archived: true });
      goalIds.push(goalId);
    }
    return { skillId, goalIds };
  }

  describe("goals", () => {
    it("archives a completed goal, keeps its credit and hides it from the list", async () => {
      const { skillId, goalIds: [goalId] } = await skillWithGoals("B", [{ done: true }, {}]);

      const res = await patchGoal(goalId, { archived: true });

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ changed: true, xpDelta: 0, goal: { id: goalId, isCompleted: true } });
      expect(res.data.goal.archivedAt).not.toBeNull();
      expect(res.data.progress).toEqual({ level: 1, creditedGoals: 1, goalsInLevel: 1, goalsPerLevel: 4, totalSkillXp: 50, archivedCredits: 1 });

      const skill = await listed(skillId, "active");
      expect(skill?.goals.map(goal => goal.id)).not.toContain(goalId);
      expect(skill?.progress).toMatchObject({ creditedGoals: 1, totalSkillXp: 50, archivedCredits: 1 });

      expect((await patchGoal(goalId, { archived: true })).data).toMatchObject({ changed: false, xpDelta: 0 });
    });

    it("makes an archived goal read-only until it is restored", async () => {
      const { skillId, goalIds: [goalId] } = await skillWithGoals("C", [{ done: true, archived: true }]);

      for (const body of [{ isCompleted: false }, { goalName: "renamed" }]) {
        const res = await patchGoal(goalId, body);
        expect(res.status).toBe(409);
        expect(res.data).toMatchObject({ code: "ARCHIVED_RESOURCE" });
      }
      expect(await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId }, select: { isCompleted: true, goalName: true } }))
        .toEqual({ isCompleted: true, goalName: "goal 0" });

      const restored = await patchGoal(goalId, { archived: false });
      expect(restored.data).toMatchObject({ changed: true, xpDelta: 0, goal: { archivedAt: null, isCompleted: true } });
      expect(restored.data.progress).toMatchObject({ creditedGoals: 1, totalSkillXp: 25, archivedCredits: 0 });
      expect((await listed(skillId))?.goals.map(goal => goal.id)).toContain(goalId);
    });

    it("keeps the level when a goal is archived at a threshold", async () => {
      const { skillId, goalIds } = await skillWithGoals("B", [{ done: true }, { done: true }, { done: true }, { done: true }]);

      const archived = await patchGoal(goalIds[0], { archived: true });
      expect(archived.data.progress).toMatchObject({ level: 2, creditedGoals: 4, goalsInLevel: 0, totalSkillXp: 200 });
      expect((await listed(skillId))?.goals).toHaveLength(3);

      // Reopening a different, active completion drops the level (GAMIFICATION example).
      const reopened = await patchGoal(goalIds[1], { isCompleted: false });
      expect(reopened.data).toMatchObject({ xpDelta: -50, progress: { level: 1, creditedGoals: 3, goalsInLevel: 3, totalSkillXp: 150, archivedCredits: 1 } });
    });

    it("archives an open goal without granting credit", async () => {
      const { goalIds: [goalId] } = await skillWithGoals("A", [{}]);

      const res = await patchGoal(goalId, { archived: true });

      expect(res.data.progress).toMatchObject({ creditedGoals: 0, totalSkillXp: 0, archivedCredits: 0 });
    });

    it.each([
      ["a string flag", { archived: "yes" }],
      ["archive with another command", { archived: true, isCompleted: false }],
    ])("rejects %s", async (_case, body) => {
      const { goalIds: [goalId] } = await skillWithGoals("B", [{}]);

      const res = await patchGoal(goalId, body);

      expect(res.status).toBe(400);
      expect((await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId } })).archivedAt).toBeNull();
    });

    it("returns 404 for another user's goal", async () => {
      const skillId = await createSkill(other.cookie);
      const goalId = await createGoal(other.cookie, skillId);

      expect((await patchGoal(goalId, { archived: true })).status).toBe(404);
      expect((await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId } })).archivedAt).toBeNull();
    });

    it.each(["archive first", "reopen first"])("serializes concurrent archive and reopen (%s)", async (order) => {
      const { goalIds: [goalId] } = await skillWithGoals("B", [{ done: true }]);
      const archive = () => patchGoal(goalId, { archived: true });
      const reopen = () => patchGoal(goalId, { isCompleted: false });

      const [first, second] = await Promise.all(order === "archive first" ? [archive(), reopen()] : [reopen(), archive()]);
      const [archiveRes, reopenRes] = order === "archive first" ? [first, second] : [second, first];

      expect(archiveRes.status).toBe(200);
      const stored = await testPrisma.goal.findUniqueOrThrow({ where: { id: goalId }, select: { isCompleted: true, archivedAt: true, rewardXp: true } });
      expect(stored.archivedAt).not.toBeNull();
      expect(stored.rewardXp).toBe(50);
      // Either the reopen landed before the archive, or the archive made it read-only.
      if (reopenRes.status === 200)
        expect(stored.isCompleted).toBe(false);
      else
        expect({ status: reopenRes.status, isCompleted: stored.isCompleted }).toEqual({ status: 409, isCompleted: true });
    });
  });

  describe("skills", () => {
    it("archives a skill without touching its goals' own archive state, and restores it", async () => {
      const { skillId, goalIds: [openId, doneId, hiddenId] } = await skillWithGoals("B", [{}, { done: true }, { done: true, archived: true }]);
      const hiddenBefore = (await testPrisma.goal.findUniqueOrThrow({ where: { id: hiddenId } })).archivedAt;

      const archived = await patchSkill(skillId, { archived: true });
      expect(archived.status).toBe(200);
      expect(archived.data.changed).toBe(true);
      expect(archived.data.skill.archivedAt).not.toBeNull();
      expect(archived.data.skill.progress).toMatchObject({ creditedGoals: 2, totalSkillXp: 100, archivedCredits: 1 });

      expect((await list()).map(skill => skill.id)).not.toContain(skillId);
      expect((await list("archived")).map(skill => skill.id)).toContain(skillId);
      expect((await listed(skillId, "archived"))?.goals.map(goal => goal.id)).toEqual([openId, doneId]);
      expect((await patchSkill(skillId, { archived: true })).data.changed).toBe(false);

      const restored = await patchSkill(skillId, { archived: false });
      expect(restored.data).toMatchObject({ changed: true, skill: { archivedAt: null } });
      expect(restored.data.skill.goals.map(goal => goal.id)).toEqual([openId, doneId]);
      expect(restored.data.skill.progress).toMatchObject({ creditedGoals: 2, totalSkillXp: 100, archivedCredits: 1 });
      expect((await list("active")).map(skill => skill.id)).toContain(skillId);
      expect((await testPrisma.goal.findUniqueOrThrow({ where: { id: hiddenId } })).archivedAt).toEqual(hiddenBefore);
    });

    it("rejects every change under an archived skill until it is restored", async () => {
      const { skillId, goalIds: [openId, hiddenId] } = await skillWithGoals("C", [{}, { archived: true }]);
      await patchSkill(skillId, { archived: true });

      const attempts = [
        await patchGoal(openId, { isCompleted: true }),
        await patchGoal(openId, { goalName: "renamed" }),
        await patchGoal(openId, { archived: true }),
        await patchGoal(hiddenId, { archived: false }),
        await apiFetch(`/api/skills/${skillId}/goals`, { method: "POST", body: { goalName: "new" }, cookie: owner.cookie }),
        await patchSkill(skillId, { rank: "S" }),
      ];

      for (const res of attempts) {
        expect(res.status).toBe(409);
        expect(res.data).toMatchObject({ code: "ARCHIVED_RESOURCE" });
      }
      expect(await testPrisma.goal.count({ where: { skillId } })).toBe(2);
      expect(await testPrisma.goal.findUniqueOrThrow({ where: { id: openId }, select: { isCompleted: true, goalName: true, archivedAt: true } }))
        .toEqual({ isCompleted: false, goalName: "goal 0", archivedAt: null });
    });

    // BF-12: the archive state is checked under the skill row lock, not before it.
    it("does not create a goal under a skill archived while the request waits", async () => {
      const skillId = await createSkill(owner.cookie, "Archived meanwhile");

      let release!: () => void;
      let locked!: () => void;
      const releaseSignal = new Promise<void>(resolve => (release = resolve));
      const lockedSignal = new Promise<void>(resolve => (locked = resolve));
      const holder = testPrisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Skill" WHERE id = ${skillId} FOR UPDATE`;
        locked();
        await releaseSignal;
        await tx.skill.update({ where: { id: skillId }, data: { archivedAt: new Date() } });
      }, { timeout: 20_000 });
      await lockedSignal;

      const pending = apiFetch(`/api/skills/${skillId}/goals`, { method: "POST", body: { goalName: "late" }, cookie: owner.cookie });
      await new Promise(resolve => setTimeout(resolve, 750));
      release();
      await holder;
      const res = await pending;

      expect(res.status).toBe(409);
      expect(res.data).toMatchObject({ code: "ARCHIVED_RESOURCE" });
      expect(await testPrisma.goal.count({ where: { skillId } })).toBe(0);
    });

    it("rejects an archive command mixed with edits or with a non-boolean flag", async () => {
      const skillId = await createSkill(owner.cookie, "Mixed");

      const mixed = await patchSkill(skillId, { archived: true, skillName: "x" });
      expect(mixed.status).toBe(400);
      expect(mixed.data).toMatchObject({ code: "INVALID_INPUT", field: "archived" });
      expect((await patchSkill(skillId, { archived: 1 })).status).toBe(400);
      expect((await testPrisma.skill.findUniqueOrThrow({ where: { id: skillId } })).archivedAt).toBeNull();
    });

    it("returns 404 when archiving another user's skill", async () => {
      const skillId = await createSkill(other.cookie, "Theirs");

      expect((await patchSkill(skillId, { archived: true })).status).toBe(404);
      expect((await testPrisma.skill.findUniqueOrThrow({ where: { id: skillId } })).archivedAt).toBeNull();
    });

    it("validates the list scope and keeps other accounts out of every scope", async () => {
      const res = await apiFetch("/api/skills?scope=deleted", { cookie: owner.cookie });
      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field: "scope" });

      const theirs = await createSkill(other.cookie, "Their archived");
      await patchSkill(theirs, { archived: true }, other.cookie);
      for (const scope of ["active", "archived", "all"])
        expect((await list(scope)).map(skill => skill.id)).not.toContain(theirs);
    });
  });
});
