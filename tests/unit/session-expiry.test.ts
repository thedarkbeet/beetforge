import { describe, expect, it } from "vitest";

import { isSessionExpired, sessionExpiresAt } from "../../src/lib/auth/session-expiry";

describe("session expiry (BF-12)", () => {
  const deadline = new Date("2026-12-22T12:00:00.000Z");

  it("treats a session as active before its deadline", () => {
    expect(isSessionExpired(deadline, new Date(deadline.getTime() - 1))).toBe(false);
  });

  it("treats a session as expired when its deadline is reached", () => {
    expect(isSessionExpired(deadline, new Date(deadline))).toBe(true);
    expect(isSessionExpired(deadline, new Date(deadline.getTime() + 1))).toBe(true);
  });

  it("issues sessions for 30 days", () => {
    expect(sessionExpiresAt(deadline).getTime() - deadline.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
