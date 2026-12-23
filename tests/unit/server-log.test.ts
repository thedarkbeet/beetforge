import { afterEach, describe, expect, it, vi } from "vitest";

import { logServerError } from "../../src/lib/server-log";

// BF-20 (SEC-07): server error logs carry no personal data or secrets.
describe("server error log (BF-20)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function capture(error: unknown): string {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logServerError("auth.login", error);
    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0][0]);
    spy.mockRestore();
    return line;
  }

  it("logs the event, error class and Prisma code as one JSON line", () => {
    const error = Object.assign(new Error("Unique constraint failed on the fields: (`email`)"), { name: "PrismaClientKnownRequestError", code: "P2002" });
    expect(JSON.parse(capture(error))).toEqual({ level: "error", event: "auth.login", error: "PrismaClientKnownRequestError", code: "P2002" });
  });

  it("never logs the message, which can echo emails, goal text or connection details", () => {
    const secret = "learner@example.test goal: Private goal postgresql://user:hunter2@db.example:5432/app";
    const line = capture(Object.assign(new Error(secret), { name: "PrismaClientValidationError" }));
    for (const fragment of ["learner@example.test", "Private goal", "hunter2", "postgresql://"])
      expect(line).not.toContain(fragment);
  });

  it("keeps a PostgreSQL SQLSTATE and drops free-form codes", () => {
    expect(JSON.parse(capture(Object.assign(new Error("x"), { code: "40P01" }))).code).toBe("40P01");
    expect(JSON.parse(capture(Object.assign(new Error("x"), { code: "user learner@example.test" }))).code).toBeUndefined();
  });

  it("handles thrown values that are not errors", () => {
    expect(JSON.parse(capture("learner@example.test"))).toEqual({ level: "error", event: "auth.login", error: "string" });
  });
});
