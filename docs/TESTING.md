# Testing beetForge

[Contributor guide](../AGENTS.md) · [Development](DEVELOPMENT.md) · [Database safety](DATABASE.md) · [API](API.md) · [Security](SECURITY.md)

## What to run and when

Write the smallest test that would catch the behavior breaking. For a bug, reproduce it with a failing case before fixing it. For a new rule, agree on examples and add them alongside the implementation. Keep unfinished features in the plan below until their code exists.

| Change                     | First check                                                 | Before merging                                                                                        |
| -------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Documentation only         | Check referenced files, examples and links                  | Review the diff. No database required.                                                                |
| XP, rank or level rule     | Table-driven unit cases once the unit suite exists          | One API test proving the saved state agrees with the rule                                             |
| Route or permission        | Corresponding API file with owner and unauthenticated cases | Full API suite, including a second account for ownership-sensitive operations                         |
| Prisma schema or migration | Apply migration history to an empty disposable database     | Rehearse the upgrade on synthetic old records. Compare ownership, counts and credit before and after. |
| Dashboard or form          | Exercise the changed path and a failed save                 | Check persistence after reload and keyboard/mobile behavior. Automate only stable critical journeys.  |

## Current baseline

Source inventory on 2026-12-21, local `dev` at `c161eaa`. Counts are declarations, not a passing test report.

| Suite                                       |  Cases | Examples in source                                                             |
| ------------------------------------------- | -----: | ------------------------------------------------------------------------------ |
| [Authentication](../tests/api/auth.test.ts) |     12 | Registration validation, duplicate email, login, identity, logout cookie       |
| [Skills](../tests/api/skills.test.ts)       |      9 | Empty list, authentication, rank validation, API default B, nested goals       |
| [Goals](../tests/api/goals.test.ts)         |     13 | Missing and foreign resources, goal creation, completion toggles and retrieval |
| **Total**                                   | **34** | Three HTTP integration files                                                   |

[Vitest](../vitest.config.ts) currently selects only `tests/api/**/*.test.ts` in the `api` project. [Global setup](../tests/vitest.global-setup.ts) starts a [Next.js development server](../tests/helpers/next-server.ts) on an available port, provides its base URL and stops it during teardown. The [HTTP helper](../tests/helpers/http.ts) sends JSON and optional cookies. The server handles HTTP requests against PostgreSQL. A separate [Prisma helper](../tests/helpers/prisma.ts) deletes test users by email, cascading to related records.

### Protect the database before any API run

1. Resolve the Prisma CLI/client mismatch described in [Development](DEVELOPMENT.md) before relying on installation, generation or migrations. Stop any Next.js dev server for this checkout.
2. Provision a fresh local PostgreSQL test instance with a dedicated role and database. Do not reuse the development database or a hosted account with personal data. No seed is needed.
3. Set both `DATABASE_URL` and `DIRECT_URL` in a fresh parent shell **before** Vitest, Next.js or Prisma starts. The root Prisma config prefers the direct URL. The server inherits the environment but sets `NODE_ENV=development`. The [suite setup](../tests/vitest.setup.ts) imports dotenv. A test filename or `NODE_ENV=test` alone does not isolate the database.
4. Verify the effective host, port, database and role for both connections against the disposable instance. Never print connection strings. Stop if unsure. A random HTTP port does not isolate database writes.
5. Apply committed migrations to that instance. Use unique synthetic users per test and clean up only records created by that test. Discard the shell afterwards so its overrides do not affect normal development.

Example for **PowerShell** using a pre-provisioned, disposable local instance mapped to port 55432. These example credentials must match that instance. This block does not create a database or run tests.

```powershell
$env:DATABASE_URL = 'postgresql://test:test@127.0.0.1:55432/beetforge_test'
$env:DIRECT_URL = $env:DATABASE_URL
$env:NODE_ENV = 'test'
```

Only after confirming the destination and a compatible Prisma 7 installation, run from the repository root.

```powershell
pnpm exec prisma generate
pnpm exec prisma migrate deploy
```

Stop on any failure. Pick one of the following commands from [package.json](../package.json).

| Command                                 | Scope                                                            |
| --------------------------------------- | ---------------------------------------------------------------- |
| `pnpm test`                             | Run everything currently discovered, which is the API suite only |
| `pnpm test:api`                         | Select the named API project                                     |
| `pnpm test:api tests/api/goals.test.ts` | Run the complete goal file while changing goal behavior          |
| `pnpm test:watch`                       | Watch the API project. Every rerun can write and delete records. |

**Proposed safeguard.** Before migrations, server startup and cleanup, require an explicit test target and verify both URLs against an allowed local or CI destination. Fail closed if either is missing or mismatched. Use credentials that cannot modify other databases. This guard is not part of the current helper.

## First improvements to the test harness

1. **Remove test ordering dependencies.** Successful login cases currently reuse an account created by a registration test. Several goal cases rely on `testGoalId` assigned by a previous creation case. Create the required account, session, skill and goal in the case or its own fixture. Keep a sequence in one test when the sequence is the behavior being tested. Run each changed case alone and then as part of the suite.
2. **Make readiness meaningful.** The server helper currently accepts any HTTP status, even 500. Expect 401 with the documented anonymous response from `GET /api/auth/me`. Check database connectivity separately. Keep startup failures visible and redact server logs.
3. **Check the response body.** The HTTP helper substitutes an empty object when JSON parsing fails. Assert status, expected content type and required fields. For malformed JSON and wrong-media-type cases, use a raw request helper because the current wrapper serializes bodies.
4. **Keep unit tests independent.** Add a separate Vitest project for `tests/unit/**/*.test.ts` without API global setup, Prisma or Next.js startup. Keep the API setup scoped to its project. A proposed `test:unit` script is not available today. Verify that a pure test runs without database variables and that both projects are discovered in CI.

## Progression test plan

Use [Gamification](GAMIFICATION.md) for the policy and [Database](DATABASE.md) for storage. These are proposed cases for the implementation. Each row should be independently reproducible.

| Credited goals | Expected level | Goals into level |
| -------------: | -------------: | ---------------: |
|              0 |              1 |                0 |
|              3 |              1 |                3 |
|              4 |              2 |                0 |
|              5 |              2 |                1 |
|             16 |              5 |                0 |
|             17 |              5 |                1 |
|             36 |             10 |                0 |

**Mixed-rank example.** With illustrative rates C = 25 and S = 100, complete two C goals, change to S, then complete two more. Expect 250 XP, level 2 and zero goals into the next level. Archive one C goal. Expect three visible goals and four credits. Archive and restore the skill. The same C goal stays hidden. Reopen the other C goal. Expect 225 XP and level 1 with three credits. If the first-reward policy is accepted, completing it again restores 250 XP.

Unit tests should cover the count boundaries and the sum of recorded awards. Integration tests should prove that the server stores the right awards and filters archived goals correctly. Do not duplicate the entire numeric table in the browser suite.

### API transition and consistency

The current PATCH is a bodyless toggle. Keep those tests until the [explicit-state contract](API.md) ships. Change the handler, both dashboard callers and the affected tests together.

| Future case                                                                                    | What to assert after a fresh read                                                                                                               |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Same goal completed twice with the same desired state                                          | One credit. An immediate sequential retry reports no change and zero XP delta.                                                                  |
| Two simultaneous completions of the same open goal                                             | One committed award. Assert the final result independently of response order.                                                                   |
| Two different open goals on the same skill completed concurrently, starting with three credits | Five credits, level 2 and one goal into the level. Both contributions remain.                                                                   |
| Invalid initial goal in a new skill draft                                                      | The request fails and no part of the draft appears. Separately force a failure after a write in an isolated transaction test to prove rollback. |
| Change rank, then reopen a prior completion                                                    | The original award is reversed. Other skills and accounts are unchanged.                                                                        |
| Archived parent or foreign goal                                                                | Reject the write. Compare stored state before and after for both accounts.                                                                      |

## Browser and security checks

Playwright is a future option. Start with these manual journeys and automate them once the UI stabilizes.

- Create an account, log in, save a skill with an initial goal, reload, complete the goal and verify persistence. Log out and confirm the next account starts with its own data.
- Once implemented, fail a nested save, verify the draft survives, retry and confirm a single saved skill. Archive and restore it on a narrow viewport.

Map the [security acceptance checks](SECURITY.md) to the lowest layer that can demonstrate them. Some checks require deployed configuration or future controls.

| ID     | Evidence to collect                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-01 | API rejects the previous session after logout and expiration. Browser can sign in again with a stale cookie.                               |
| SEC-02 | Two synthetic accounts see only their own lists, archive entries and totals. Foreign and missing lookups both return 404.                  |
| SEC-03 | Once request protection ships, intended browser writes succeed and rejected requests leave data unchanged.                                 |
| SEC-04 | API rejects disallowed fields and invalid types. Browser renders user text literally.                                                      |
| SEC-05 | Once throttling ships, verify the configured limit and recovery with a controlled clock and shared counters.                               |
| SEC-06 | Use the progression, concurrency and rollback cases above.                                                                                 |
| SEC-07 | Check response field allowlists, redacted logs and cache behavior after account switching.                                                 |
| SEC-08 | Verify HTTPS, cookies, headers and database permissions in an authorized staging environment. Local dev cannot establish these properties. |

## CI, coverage and definition of done

**Today.** The [test workflow](../.github/workflows/test.yaml) runs on pushes and pull requests targeting `main` or `dev`. It provisions PostgreSQL 16, sets both URLs, uses Node 22, installs dependencies, generates the client, applies migrations and runs `pnpm test`. The [lint workflow](../.github/workflows/lint.yaml) runs on pull requests to `main` only. Repository configuration does not establish whether branch protection requires these jobs.

**Proposed merge checks.** Run lint, application type checking, unit tests and isolated API tests for both target branches. Add a production build before release and a browser smoke test when available. The current [tsconfig](../tsconfig.json) excludes tests. Add a test-specific type check before claiming test code is type-checked.

**Coverage.** No coverage percentage is enforced here. Start with the behaviors above. When coverage tooling is added, measure branch coverage for progression, ownership and state changes. Review missed branches in changed code before setting a numerical threshold. Exclude generated Prisma code from application coverage.

A change is ready when the relevant checks pass, failure behavior is covered, the diff contains no credentials or unrelated work and updated contracts match the code. Report skipped checks and reasons. A declared test, a source review and a passing runtime test are different evidence.
