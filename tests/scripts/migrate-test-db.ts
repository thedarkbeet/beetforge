/**
 * Applies committed migrations to the disposable test database only.
 *
 * Loads `.env.test` (shell variables win), runs the same fail-closed guard as
 * the API suite and then runs `prisma migrate deploy`.
 */
import { spawnSync } from "node:child_process";

import { config as loadEnv } from "dotenv";

import { assertTestDatabase } from "../helpers/db-guard";

loadEnv({ path: ".env.test", quiet: true });

const target = assertTestDatabase();
console.log(`[test-db] Applying migrations to ${target.host}:${target.port}/${target.database}`);

const result = spawnSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});

process.exit(result.status ?? 1);
