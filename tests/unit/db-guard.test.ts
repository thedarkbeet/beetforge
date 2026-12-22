import { describe, expect, it } from "vitest";

import { assertTestDatabase } from "../helpers/db-guard";

const TEST_URL = "postgresql://test:test@127.0.0.1:55432/beetforge_test";

function env(vars: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return { ...vars } as NodeJS.ProcessEnv;
}

describe("assertTestDatabase", () => {
  it("accepts matching local *_test targets", () => {
    expect(assertTestDatabase(env({ DATABASE_URL: TEST_URL, DIRECT_URL: TEST_URL }))).toEqual({
      host: "127.0.0.1",
      port: "55432",
      database: "beetforge_test",
    });
  });

  it.each([
    ["DATABASE_URL missing", { DIRECT_URL: TEST_URL }],
    ["DIRECT_URL missing", { DATABASE_URL: TEST_URL }],
    ["empty value", { DATABASE_URL: "", DIRECT_URL: TEST_URL }],
    ["invalid URL", { DATABASE_URL: "not a url", DIRECT_URL: TEST_URL }],
    ["non-postgres protocol", { DATABASE_URL: "mysql://u:p@127.0.0.1/x_test", DIRECT_URL: TEST_URL }],
  ])("rejects %s", (_label, vars) => {
    expect(() => assertTestDatabase(env(vars))).toThrow(/\[db-guard\]/);
  });

  it("rejects a development database name", () => {
    const dev = "postgresql://u:p@localhost:5432/beetforge";
    expect(() => assertTestDatabase(env({ DATABASE_URL: dev, DIRECT_URL: dev }))).toThrow(/_test/);
  });

  it("rejects mismatched application and CLI targets", () => {
    const other = "postgresql://test:test@127.0.0.1:55433/beetforge_test";
    expect(() => assertTestDatabase(env({ DATABASE_URL: TEST_URL, DIRECT_URL: other }))).toThrow(/same test database/);
  });

  it("rejects remote hosts outside CI and allows them in CI", () => {
    const remote = "postgresql://u:p@db.example.com:5432/app_test";
    expect(() => assertTestDatabase(env({ DATABASE_URL: remote, DIRECT_URL: remote }))).toThrow(/non-local/);
    expect(assertTestDatabase(env({ DATABASE_URL: remote, DIRECT_URL: remote, CI: "true" })).host).toBe("db.example.com");
  });

  it("never includes credentials in error messages", () => {
    const secret = "postgresql://admin:s3cr3t@localhost:5432/beetforge";
    try {
      assertTestDatabase(env({ DATABASE_URL: secret, DIRECT_URL: secret }));
      expect.unreachable();
    }
    catch (error) {
      expect(String(error)).not.toContain("s3cr3t");
    }
  });
});
