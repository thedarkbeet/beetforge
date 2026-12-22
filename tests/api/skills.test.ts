import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TestUser } from "../helpers";

import {
  apiFetch,
  createGoal,
  createSkill,
  createUserTracker,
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
      expect(res.data.skill.progress).toEqual({ level: 1, creditedGoals: 0, goalsInLevel: 0, goalsPerLevel: 4, totalSkillXp: 0 });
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
