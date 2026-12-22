/**
 * Vercel build entry point. Vercel runs `pnpm vercel-build` instead of `build`.
 *
 * Production deployments (VERCEL_ENV=production) apply committed migrations
 * with `prisma migrate deploy` before `next build`. Every other environment
 * only builds. Production requires DIRECT_URL (Supabase Session pooler) so the
 * CLI never falls back to a transaction-pooled DATABASE_URL.
 */
import { spawnSync } from "node:child_process";

/* eslint-disable no-console, node/no-process-env */

function run(command: string): void {
  console.log(`[vercel-build] ${command}`);
  // shell resolves the pnpm .bin shims on every platform; commands are fixed strings.
  const result = spawnSync(command, { stdio: "inherit", shell: true });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const environment = process.env.VERCEL_ENV ?? "local";

if (environment === "production") {
  if (!process.env.DIRECT_URL) {
    console.error("[vercel-build] DIRECT_URL is required to migrate production.");
    process.exit(1);
  }
  run("prisma migrate deploy");
}
else {
  console.log(`[vercel-build] ${environment}: skipping migrations`);
}

run("next build");
