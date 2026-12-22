import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createGoal,
  createSkill,
  createUserTracker,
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

    it("always creates goals open, even if the client sends isCompleted", async () => {
      const skillId = await createSkill(owner.cookie);

      const res = await apiFetch<{ goal: Goal }>(`/api/skills/${skillId}/goals`, {
        method: "POST",
        body: { goalName: "Prechecked attempt", isCompleted: true },
        cookie: owner.cookie,
      });

      expect(res.status).toBe(201);
      expect(res.data.goal.isCompleted).toBe(false);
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
    it("returns 401 without authentication", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch(`/api/goals/${goalId}`, {
        method: "PATCH",
      });

      expect(res.status).toBe(401);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 404 when goal does not exist", async () => {
      const res = await apiFetch("/api/goals/nonexistent-goal-id", {
        method: "PATCH",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(404);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 404 when goal belongs to another user", async () => {
      const otherSkillId = await createSkill(other.cookie, "Other User Skill");
      const otherGoalId = await createGoal(other.cookie, otherSkillId, "Other user goal");

      const res = await apiFetch(`/api/goals/${otherGoalId}`, {
        method: "PATCH",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(404);
      expect(res.data).toHaveProperty("error");
    });

    it("returns 200 and toggles isCompleted from false to true", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch<{ goal: Goal }>(`/api/goals/${goalId}`, {
        method: "PATCH",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(200);
      expect(res.data.goal).toBeDefined();
      expect(res.data.goal.isCompleted).toBe(true);
      expect(res.data.goal.id).toBe(goalId);
    });

    it("returns 200 and toggles isCompleted from true back to false", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      // The sequence is the behavior under test: complete, then reopen.
      const first = await apiFetch<{ goal: Goal }>(`/api/goals/${goalId}`, {
        method: "PATCH",
        cookie: owner.cookie,
      });
      expect(first.data.goal.isCompleted).toBe(true);

      const res = await apiFetch<{ goal: Goal }>(`/api/goals/${goalId}`, {
        method: "PATCH",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(200);
      expect(res.data.goal.isCompleted).toBe(false);
    });

    it("includes skillId in response", async () => {
      const skillId = await createSkill(owner.cookie);
      const goalId = await createGoal(owner.cookie, skillId);

      const res = await apiFetch<{ goal: Goal }>(`/api/goals/${goalId}`, {
        method: "PATCH",
        cookie: owner.cookie,
      });

      expect(res.status).toBe(200);
      expect(res.data.goal.skillId).toBe(skillId);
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
