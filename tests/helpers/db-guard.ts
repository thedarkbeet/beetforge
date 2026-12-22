/**
 * Fail-closed guard for integration tests.
 *
 * Integration tests create and delete users. They must only ever run against
 * a dedicated disposable database. This guard rejects the run before any
 * server start, migration or cleanup when the target is missing or looks
 * like a non-test database. It never prints connection strings.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

type Target = { host: string; port: string; database: string };

function parseTarget(name: string, value: string | undefined): Target {
  if (!value) {
    throw new Error(
      `[db-guard] ${name} is not set. Integration tests need DATABASE_URL and DIRECT_URL `
      + "pointing to the same disposable *_test database. See docs/TESTING.md.",
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  }
  catch {
    throw new Error(`[db-guard] ${name} is not a valid URL.`);
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error(`[db-guard] ${name} must use the postgresql protocol.`);
  }

  return {
    host: url.hostname,
    port: url.port || "5432",
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
  };
}

function describe(target: Target): string {
  return `${target.host}:${target.port}/${target.database}`;
}

export function assertTestDatabase(env: NodeJS.ProcessEnv = process.env): Target {
  const app = parseTarget("DATABASE_URL", env.DATABASE_URL);
  const direct = parseTarget("DIRECT_URL", env.DIRECT_URL);

  if (describe(app) !== describe(direct)) {
    throw new Error(
      `[db-guard] DATABASE_URL (${describe(app)}) and DIRECT_URL (${describe(direct)}) `
      + "must target the same test database.",
    );
  }

  if (!app.database.endsWith("_test")) {
    throw new Error(
      `[db-guard] Refusing to run integration tests against "${app.database}". `
      + "The database name must end with \"_test\".",
    );
  }

  if (!LOCAL_HOSTS.has(app.host) && env.CI !== "true") {
    throw new Error(
      `[db-guard] Refusing to run integration tests against non-local host "${app.host}" outside CI.`,
    );
  }

  return app;
}
