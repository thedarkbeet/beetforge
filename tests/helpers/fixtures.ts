import { extractSessionCookie } from "./cookies";
import { apiFetch } from "./http";
import { cleanupUserByEmail, uniqueEmail } from "./prisma";

export const TEST_PASSWORD = "securePass123!";

export type TestUser = { email: string; cookie: string };

/**
 * Tracks synthetic users created by fixtures so a test file can remove
 * exactly the records it created.
 */
export function createUserTracker() {
  const emails = new Set<string>();

  return {
    /** Registers a fresh user through the API and returns a session cookie. */
    async create(prefix = "user"): Promise<TestUser> {
      const email = uniqueEmail(prefix);
      emails.add(email);

      const register = await apiFetch("/api/auth/register", {
        method: "POST",
        body: { email, password: TEST_PASSWORD },
      });
      if (register.status !== 201) {
        throw new Error(`[fixtures] register failed with ${register.status}`);
      }

      const login = await apiFetch("/api/auth/login", {
        method: "POST",
        body: { email, password: TEST_PASSWORD },
      });
      const cookie = extractSessionCookie(login.setCookie);
      if (login.status !== 200 || !cookie) {
        throw new Error(`[fixtures] login failed with ${login.status}`);
      }

      return { email, cookie };
    },

    /** Reserves an email that a test registers itself, for cleanup. */
    track(email: string): string {
      emails.add(email);
      return email;
    },

    async cleanup(): Promise<void> {
      for (const email of emails) {
        await cleanupUserByEmail(email);
      }
      emails.clear();
    },
  };
}

export async function createSkill(cookie: string, skillName = "Fixture skill", rank?: "S" | "A" | "B" | "C"): Promise<string> {
  const res = await apiFetch<{ skill: { id: string } }>("/api/skills", {
    method: "POST",
    body: { skillName, rank },
    cookie,
  });
  if (res.status !== 201) {
    throw new Error(`[fixtures] create skill failed with ${res.status}`);
  }
  return res.data.skill.id;
}

export async function createGoal(cookie: string, skillId: string, goalName = "Fixture goal"): Promise<string> {
  const res = await apiFetch<{ goal: { id: string } }>(`/api/skills/${skillId}/goals`, {
    method: "POST",
    body: { goalName },
    cookie,
  });
  if (res.status !== 201) {
    throw new Error(`[fixtures] create goal failed with ${res.status}`);
  }
  return res.data.goal.id;
}
