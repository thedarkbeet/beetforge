import { config as loadEnv } from "dotenv";
import { defineConfig } from "vitest/config";

// Optional local test environment. Variables already set in the shell win.
// The API project's db guard rejects any target that is not a *_test database.
loadEnv({ path: ".env.test", quiet: true });

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          // Pure unit tests: no database, no Next.js server.
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "api",
          // Only run files matching *.test.ts in tests/api
          include: ["tests/api/**/*.test.ts"],
          // Run tests sequentially to avoid race conditions on shared DB
          sequence: {
            concurrent: false,
          },
          // Integration test files share one Next.js server and database
          fileParallelism: false,
          // Global setup: guard the database and start Next dev server once
          globalSetup: "./tests/vitest.global-setup.ts",
          // Setup file runs before each test file
          setupFiles: ["./tests/vitest.setup.ts"],
          // Increase timeout for integration tests (server startup, network, etc.)
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
