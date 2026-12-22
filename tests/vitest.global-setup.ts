import type { TestProject } from "vitest/node";

import { assertTestDatabase } from "./helpers/db-guard";
import { startNextServer, stopNextServer } from "./helpers/next-server";

declare module "vitest" {
  // Declaration merging requires an interface.
  // eslint-disable-next-line ts/consistent-type-definitions
  interface ProvidedContext {
    baseUrl: string;
  }
}

export default async function globalSetup(project: TestProject) {
  // Fail closed before the Next.js server can write to a non-test database.
  const target = assertTestDatabase();
  console.log(`[test] Using test database ${target.host}:${target.port}/${target.database}`);

  const { baseUrl } = await startNextServer();
  project.provide("baseUrl", baseUrl);

  return async () => {
    await stopNextServer();
  };
}
