/**
 * BF-12: two-account isolation and integrity (docs/SECURITY.md, SEC-02, SEC-06, SEC-07).
 * Every denied write asserts both the response and unchanged stored data for both accounts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import { apiFetch, createGoal, createSkill, createUserTracker, testPrisma } from "../helpers";

type Progress = { level: number; creditedGoals: number; goalsInLevel: number; goalsPerLevel: number; totalSkillXp: number; archivedCredits: number };
type GoalView = { id: string; skillId: string; goalName: string; isCompleted: boolean; completedAt: string | null; archivedAt: string | null };
type SkillView = { id: string; skillName: string; description: string | null; rank: string; archivedAt: string | null; createdAt: string; goals: GoalView[]; progress: Progress };

type Account = TestUser & {
  id: string;
  active: string;
  archived: string;
  /** g1 completed, g2 open, g3 completed and archived (all in `active`); g4 completed and g5 open in `archived`. */
  goals: { g1: string; g2: string; g3: string; g4: string; g5: string };
};

const MISSING_ID = "missing-resource-id";

describe("account isolation and integrity (BF-12)", () => {
  const users = createUserTracker();
  let alice: Account;
  let bob: Account;

  const patchGoal = (goalId: string, body: unknown, cookie: string) =>
    apiFetch<{ goal: GoalView; progress: Progress; changed: boolean }>(`/api/goals/${goalId}`, { method: "PATCH", body, cookie });
  const patchSkill = (skillId: string, body: unknown, cookie: string) =>
    apiFetch<{ skill: SkillView; changed: boolean }>(`/api/skills/${skillId}`, { method: "PATCH", body, cookie });
  const list = async (cookie: string, scope = "all") => {
    const res = await apiFetch<{ skills: SkillView[] }>(`/api/skills?scope=${scope}`, { cookie });
    expect(res.status).toBe(200);
    return res.data.skills;
  };

  async function userId(cookie: string) {
    return (await apiFetch<{ user: { id: string } }>("/api/auth/me", { cookie })).data.user.id;
  }

  /** Registers an account holding completed, open, archived and restored-style data. */
  async function seed(prefix: string): Promise<Account> {
    const user = await users.create(prefix);
    const active = await createSkill(user.cookie, `${prefix} active`, "B");
    const g1 = await createGoal(user.cookie, active, "g1");
    const g2 = await createGoal(user.cookie, active, "g2");
    const g3 = await createGoal(user.cookie, active, "g3");
    const archived = await createSkill(user.cookie, `${prefix} archived`, "C");
    const g4 = await createGoal(user.cookie, archived, "g4");
    const g5 = await createGoal(user.cookie, archived, "g5");
    for (const goalId of [g1, g3, g4])
      expect((await patchGoal(goalId, { isCompleted: true }, user.cookie)).status).toBe(200);
    expect((await patchGoal(g3, { archived: true }, user.cookie)).status).toBe(200);
    expect((await patchSkill(archived, { archived: true }, user.cookie)).status).toBe(200);
    return { ...user, id: await userId(user.cookie), active, archived, goals: { g1, g2, g3, g4, g5 } };
  }

  /** Every stored skill and goal of an account, including timestamps that any write would move. */
  const snapshot = (id: string) => testPrisma.skill.findMany({
    where: { userId: id },
    orderBy: { createdAt: "asc" },
    include: { goals: { orderBy: { createdAt: "asc" } } },
  });

  beforeAll(async () => {
    alice = await seed("iso-alice");
    bob = await seed("iso-bob");
  });

  afterAll(async () => {
    await users.cleanup();
  });

  describe("reads", () => {
    it.each(["alice", "bob"] as const)("%s sees only their own skills, goals and counts in every scope", async (name) => {
      const me = name === "alice" ? alice : bob;
      const other = name === "alice" ? bob : alice;
      const ids = (skills: SkillView[]) => skills.map(skill => skill.id);

      expect(ids(await list(me.cookie, "active"))).toEqual([me.active]);
      expect(ids(await list(me.cookie, "archived"))).toEqual([me.archived]);
      const all = await list(me.cookie, "all");
      expect(ids(all)).toEqual([me.active, me.archived]);

      const [active, archived] = all;
      expect(active.goals.map(goal => goal.id)).toEqual([me.goals.g1, me.goals.g2]);
      expect(active.progress).toEqual({ level: 1, creditedGoals: 2, goalsInLevel: 2, goalsPerLevel: 4, totalSkillXp: 100, archivedCredits: 1 });
      expect(archived.goals.map(goal => goal.id)).toEqual([me.goals.g4, me.goals.g5]);
      expect(archived.progress).toEqual({ level: 1, creditedGoals: 1, goalsInLevel: 1, goalsPerLevel: 4, totalSkillXp: 25, archivedCredits: 0 });

      const body = JSON.stringify(all);
      for (const id of [other.id, other.active, other.archived, ...Object.values(other.goals)])
        expect(body).not.toContain(id);
    });

    it("returns only the signed-in account's public fields from /me", async () => {
      const res = await apiFetch<{ user: Record<string, unknown> }>("/api/auth/me", { cookie: alice.cookie });

      expect(res.status).toBe(200);
      expect(res.data).toEqual({ user: { id: alice.id, email: alice.email } });
    });
  });

  describe("writes to another account's records", () => {
    const skillCommands = [{ skillName: "Taken" }, { description: "Taken" }, { rank: "S" }, { archived: true }, { archived: false }];
    const goalCommands = [{ isCompleted: true }, { isCompleted: false }, { goalName: "Taken" }, { archived: true }, { archived: false }];

    /** The foreign response must be indistinguishable from a missing ID. */
    async function expectNotFound(send: (id: string) => Promise<{ status: number; data: unknown }>, foreignId: string) {
      const [foreign, missing] = [await send(foreignId), await send(MISSING_ID)];
      expect(foreign.status).toBe(404);
      expect(foreign.data).toEqual(missing.data);
    }

    it("rejects every skill command and goal creation with the same 404 as a missing skill", async () => {
      const before = [await snapshot(alice.id), await snapshot(bob.id)];

      // The archived skill must answer 404, not reveal its archive state with 409.
      for (const skillId of [bob.active, bob.archived]) {
        for (const body of skillCommands)
          await expectNotFound(id => patchSkill(id, body, alice.cookie), skillId);
        await expectNotFound(id => apiFetch(`/api/skills/${id}/goals`, { method: "POST", body: { goalName: "Taken" }, cookie: alice.cookie }), skillId);
      }

      expect([await snapshot(alice.id), await snapshot(bob.id)]).toEqual(before);
    });

    it("rejects every goal command with the same 404 as a missing goal, also for archived goals and parents", async () => {
      const before = [await snapshot(alice.id), await snapshot(bob.id)];

      for (const goalId of Object.values(bob.goals)) {
        for (const body of goalCommands)
          await expectNotFound(id => patchGoal(id, body, alice.cookie), goalId);
      }

      expect([await snapshot(alice.id), await snapshot(bob.id)]).toEqual(before);
    });

    it("does not let a request body choose the owner of a new skill", async () => {
      const before = [await snapshot(alice.id), await snapshot(bob.id)];

      const res = await apiFetch("/api/skills", { method: "POST", body: { skillName: "Planted", userId: bob.id }, cookie: alice.cookie });

      expect(res.status).toBe(400);
      expect(res.data).toMatchObject({ code: "INVALID_INPUT", field: "userId" });
      expect([await snapshot(alice.id), await snapshot(bob.id)]).toEqual(before);
    });
  });

  describe("integrity across accounts", () => {
    it("binds a created skill and its goals to the session account", async () => {
      const user = await users.create("iso-create");
      const id = await userId(user.cookie);

      const res = await apiFetch<{ skill: SkillView }>("/api/skills", {
        method: "POST",
        body: { skillName: "Mine", goals: [{ goalName: "first" }] },
        cookie: user.cookie,
      });
      expect(res.status).toBe(201);
      const goalId = await createGoal(user.cookie, res.data.skill.id, "second");

      const stored = await testPrisma.skill.findUniqueOrThrow({ where: { id: res.data.skill.id }, include: { goals: true } });
      expect(stored.userId).toBe(id);
      expect(stored.goals.map(goal => goal.userId)).toEqual([id, id]);
      expect(stored.goals.map(goal => goal.id)).toContain(goalId);
    });

    it("keeps restored data private to its owner", async () => {
      const owner = await seed("iso-restore");
      const stranger = await users.create("iso-stranger");

      expect((await patchSkill(owner.archived, { archived: false }, stranger.cookie)).status).toBe(404);
      const restored = await patchSkill(owner.archived, { archived: false }, owner.cookie);
      expect(restored.status).toBe(200);
      expect(restored.data.skill.goals.map(goal => goal.id)).toEqual([owner.goals.g4, owner.goals.g5]);

      // Restoring the skill keeps g3 individually archived and visible to nobody else.
      expect((await patchGoal(owner.goals.g3, { archived: false }, stranger.cookie)).status).toBe(404);
      expect(await list(stranger.cookie)).toEqual([]);
      expect((await list(owner.cookie, "active")).map(skill => skill.id)).toEqual([owner.active, owner.archived]);
    });

    it("keeps each account's credit separate under concurrent writes from both accounts", async () => {
      const [first, second] = [await users.create("iso-race-a"), await users.create("iso-race-b")];
      const setup = async (user: TestUser) => {
        const skillId = await createSkill(user.cookie, "Race", "A");
        const goalIds = [];
        for (let i = 0; i < 3; i++)
          goalIds.push(await createGoal(user.cookie, skillId, `race ${i}`));
        return { skillId, goalIds };
      };
      const [a, b] = [await setup(first), await setup(second)];

      const own = [...a.goalIds.map(id => patchGoal(id, { isCompleted: true }, first.cookie)), ...b.goalIds.map(id => patchGoal(id, { isCompleted: true }, second.cookie))];
      const foreign = [...b.goalIds.map(id => patchGoal(id, { isCompleted: false }, first.cookie)), ...a.goalIds.map(id => patchGoal(id, { archived: true }, second.cookie))];
      const [ownResults, foreignResults] = await Promise.all([Promise.all(own), Promise.all(foreign)]);

      expect(ownResults.map(res => res.status)).toEqual(Array.from({ length: 6 }, () => 200));
      expect(foreignResults.map(res => res.status)).toEqual(Array.from({ length: 6 }, () => 404));
      for (const user of [first, second]) {
        const [skill] = await list(user.cookie);
        expect(skill.goals.every(goal => goal.isCompleted && goal.archivedAt === null)).toBe(true);
        expect(skill.progress).toEqual({ level: 1, creditedGoals: 3, goalsInLevel: 3, goalsPerLevel: 4, totalSkillXp: 225, archivedCredits: 0 });
      }
    });

    it("refuses a goal whose own owner differs from its skill's owner", async () => {
      // Not producible through the API: both owner columns must match the session (SECURITY ownership transition).
      const inconsistent = await testPrisma.goal.create({
        data: { userId: bob.id, skillId: alice.active, goalName: "inconsistent" },
      });
      try {
        for (const user of [alice, bob])
          expect((await patchGoal(inconsistent.id, { isCompleted: true }, user.cookie)).status).toBe(404);
        expect(await testPrisma.goal.findUniqueOrThrow({ where: { id: inconsistent.id } })).toEqual(inconsistent);
      }
      finally {
        await testPrisma.goal.delete({ where: { id: inconsistent.id } });
      }
    });
  });

  describe("response fields", () => {
    it("keeps personal and authentication responses out of every cache", async () => {
      const responses = [
        await apiFetch("/api/auth/me", { cookie: alice.cookie }),
        await apiFetch("/api/auth/me"),
        await apiFetch("/api/skills?scope=all", { cookie: alice.cookie }),
        await patchGoal(alice.goals.g2, { goalName: "g2" }, alice.cookie),
        await apiFetch("/api/auth/login", { method: "POST", body: { email: alice.email, password: "wrong-password" } }),
      ];
      for (const res of responses)
        expect(res.headers.get("cache-control")).toBe("private, no-store");
    });

    it("never returns owner IDs, password hashes or token digests", async () => {
      const responses = [
        await apiFetch("/api/auth/me", { cookie: alice.cookie }),
        await apiFetch("/api/skills?scope=all", { cookie: alice.cookie }),
        await patchGoal(alice.goals.g2, { goalName: "g2" }, alice.cookie),
        await patchSkill(alice.active, { rank: "B" }, alice.cookie),
      ];
      for (const res of responses) {
        expect(res.status).toBe(200);
        const body = JSON.stringify(res.data);
        for (const key of ["userId", "passwordHash", "tokenHash", "currentXp", "nextLevelXp"])
          expect(body).not.toContain(key);
      }
    });
  });
});
