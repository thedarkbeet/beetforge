# Testing beetForge

[Contributor guide](../AGENTS.md) · [Development](DEVELOPMENT.md) · [Database safety](DATABASE.md) · [API](API.md) · [Security](SECURITY.md)

## What to run and when

Write the smallest test that would catch the behavior breaking. For a bug, reproduce it with a failing case before fixing it. For a new rule, agree on examples and add them alongside the implementation. Keep unfinished features in the plan below until their code exists.

| Change                     | First check                                                 | Before merging                                                                                        |
| -------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Documentation only         | Check referenced files, examples and links                  | Review the diff. No database required.                                                                |
| XP, rank or level rule     | Table-driven cases in `tests/unit` (`pnpm test:unit`)       | One API test proving the saved state agrees with the rule                                             |
| Route or permission        | Corresponding API file with owner and unauthenticated cases | Full API suite, including a second account for ownership-sensitive operations                         |
| Prisma schema or migration | Apply migration history to an empty disposable database     | Rehearse the upgrade on synthetic old records. Compare ownership, counts and credit before and after. |
| Dashboard or form          | Exercise the changed path and a failed save                 | Check persistence after reload and keyboard/mobile behavior. Automate only stable critical journeys.  |

## Current baseline

Source inventory on 2026-12-23 after BF-20. Counts are declarations; the latest run passed all of them.

| Suite                                                        |   Cases | Examples in source                                                                                                                    |
| ------------------------------------------------------------ | ------: | ------------------------------------------------------------------------------------------------------------------------------------- |
| [Authentication](../tests/api/auth.test.ts)                  |      23 | Registration and login outcomes, logout, session lifecycle, malformed and mistyped credentials, concurrent registration               |
| [Skills](../tests/api/skills.test.ts)                        |      27 | Authentication, rank validation, default B, nested draft goals, rejected types and server-owned fields, rollback                      |
| [Goals](../tests/api/goals.test.ts)                          |      31 | Goal creation, explicit completion, rejected bodies, level boundary, frozen reward, row lock, concurrency, failed write               |
| [Edit](../tests/api/edit.test.ts)                            |      15 | Skill edits, rename, rank change affecting future awards only                                                                         |
| [Archive](../tests/api/archive.test.ts)                      |      15 | Archive and restore, read-only rules, scopes, concurrent archive, goal creation racing an archive                                     |
| [Isolation](../tests/api/isolation.test.ts)                  |      12 | Two accounts: reads in every scope, foreign 404 equal to missing, unchanged stores, restored data, concurrency, fields, cache headers |
| [Input limits](../tests/api/limits.test.ts)                  |      13 | Each text limit at and over the boundary, draft goal count, body size 413, largest escaped draft accepted                             |
| [Security headers](../tests/api/security-headers.test.ts)    |       5 | Static headers on pages, API and assets; per-request nonce on every page script; 404 page under the CSP; dashboard redirect           |
| [Throttling](../tests/api/throttle.test.ts)                  |       7 | 429 with `Retry-After` per email and IP, recovery after the window, successes not counted, registration limits                        |
| [Request integrity](../tests/api/request-integrity.test.ts)  |      15 | Foreign, `null` and missing origins and non-JSON bodies on every write route leave data unchanged; reads and JSON with charset pass   |
| [DB guard](../tests/unit/db-guard.test.ts)                   |      10 | Missing, mismatched, non-test and remote targets; no credentials in errors                                                            |
| [Progression](../tests/unit/progression.test.ts)             |      52 | Credits per level at each rank, mixed ranks, worked example, boundary reversal                                                        |
| [Character summary](../tests/unit/character-summary.test.ts) |       3 | Empty account, product example, archived credit counted once                                                                          |
| [Session expiry](../tests/unit/session-expiry.test.ts)       |       3 | Deadline is inclusive, 30-day lifetime                                                                                                |
| [Server log](../tests/unit/server-log.test.ts)               |       4 | One JSON line with event, class and code; messages with emails, goal text or credentials never logged                                 |
| [Security headers](../tests/unit/security-headers.test.ts)   |       4 | Production policy, development eval, preview allowances, nonce entropy                                                                |
| [Request integrity](../tests/unit/request-integrity.test.ts) |       8 | Safe methods, exact origin match, trusted origins, content types, body size, forwarded headers                                        |
| [Auth throttle](../tests/data/auth-throttle.test.ts)         |       9 | Controlled clock: limit, exact retry time, window recovery, IP across emails, forgiveness, digests, concurrency, cleanup              |
| [Reward backfill](../tests/data/reward-backfill.test.ts)     |      13 | Both migrations and rollbacks, preview, idempotent backfill, refusals, constraints                                                    |
| **Total**                                                    | **269** | Ten HTTP integration files, seven unit files and two data files                                                                       |

[Vitest](../vitest.config.ts) defines three projects that run in order: `unit`, `api`, then `data`. `unit` runs `tests/unit/**/*.test.ts` without a database or server. `data` runs `tests/data/**/*.test.ts` against the guarded test database without a server. Its maintenance rehearsals act on the whole database, so it runs after `api`. Each project sets an explicit `sequence.groupOrder`: a non-parallel project left at the default 0 is moved to a final group. `api` runs `tests/api/**/*.test.ts` sequentially, one file at a time. Its [global setup](../tests/vitest.global-setup.ts) runs the [database guard](../tests/helpers/db-guard.ts), then starts a [Next.js development server](../tests/helpers/next-server.ts) on an available port with the current Node binary and waits for a JSON 401 from `GET /api/auth/me`. The [HTTP helper](../tests/helpers/http.ts) sends JSON and optional cookies, plus a random `X-Forwarded-For` per request so the per-IP auth throttle does not couple unrelated tests (pass `ip` to fix it). [Fixtures](../tests/helpers/fixtures.ts) register synthetic users and create skills and goals per case, so any single case can run on its own. The [Prisma helper](../tests/helpers/prisma.ts) runs the guard on import and deletes only the users a file created.

### Protect the database before any API run

The API suite fails closed. Before server start and before any cleanup it requires `DATABASE_URL` and `DIRECT_URL` to target the same database, whose name ends with `_test`, on a local host (`localhost`, `127.0.0.1`, `::1`). Remote hosts are allowed only when `CI=true`. Errors name the host, port and database, never credentials. Without a test target the run stops before Next.js starts.

1. Stop any `next dev` for this checkout. A second dev server cannot acquire `.next/dev/lock`, and the test server exits.
2. Start the disposable database. The Compose `postgres-test` service uses the `test` profile, binds `127.0.0.1:55432` (override with `POSTGRES_TEST_PORT`) and keeps data in tmpfs, so it is empty after every restart. The development `postgres` service is not affected.
3. Copy `.env.test.example` to `.env.test`. [Vitest config](../vitest.config.ts) and the migration script load it. Variables already set in the shell take precedence. The development `.env` is never used for tests, because it fails the guard.
4. Apply committed migrations. The [migration script](../tests/scripts/migrate-test-db.ts) runs the same guard first.

```sh
pnpm test:db:up
cp .env.test.example .env.test
pnpm test:db:migrate
pnpm test
```

Use unique synthetic users per test and clean up only records created by that test. Stop the container with `pnpm test:db:down` when done.

| Command                                 | Scope                                                                |
| --------------------------------------- | -------------------------------------------------------------------- |
| `pnpm test`                             | All three projects, in order                                         |
| `pnpm test:unit`                        | Unit project. No database or server.                                 |
| `pnpm test:api`                         | API project against the guarded test database                        |
| `pnpm test:data`                        | Data maintenance rehearsals. Test database, no server.               |
| `pnpm test:api tests/api/goals.test.ts` | Run the complete goal file while changing goal behavior              |
| `pnpm test:watch`                       | Watch the API project. Every rerun can write and delete records.     |
| `pnpm typecheck`                        | Application type check plus [test type check](../tsconfig.test.json) |

## Remaining harness improvements

1. **Check the response body.** The HTTP helper substitutes an empty object when JSON parsing fails. Assert status, expected content type and required fields. Send malformed JSON with the helper's `rawBody` option (BF-12). The helper sends the test server's `Origin` on every write and `Content-Type: application/json` with a body; override them with `origin` and `contentType`, where null omits the header (BF-14).
2. **Redact server logs.** The server helper echoes Next.js output. Keep startup failures visible without printing environment values.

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

### API consistency cases

The explicit-state PATCH shipped in BF-07 and nested creation in BF-08. The bodyless toggle tests were replaced. Assert each case after a fresh read.

| Case                                                                                           | What to assert                                                                                                                                  | Coverage                                                                                  |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Same goal completed twice with the same desired state                                          | One credit. An immediate sequential retry reports no change and zero XP delta.                                                                  | [Goal tests](../tests/api/goals.test.ts) (BF-07)                                          |
| Two simultaneous completions of the same open goal                                             | One committed award. Assert the final result independently of response order.                                                                   | [Goal tests](../tests/api/goals.test.ts) (BF-07)                                          |
| Two different open goals on the same skill completed concurrently, starting with three credits | Five credits, level 2 and one goal into the level. Both contributions remain.                                                                   | [Goal tests](../tests/api/goals.test.ts) (BF-07), four concurrent goals from zero credits |
| Invalid initial goal in a new skill draft                                                      | The request fails and no part of the draft appears. Separately force a failure after a write in an isolated transaction test to prove rollback. | [Skill tests](../tests/api/skills.test.ts) (BF-08)                                        |
| Change rank, then reopen a prior completion                                                    | The original award is reversed. Other skills and accounts are unchanged.                                                                        | [Goal tests](../tests/api/goals.test.ts) (BF-07)                                          |
| Archived parent or foreign goal                                                                | Reject the write. Compare stored state before and after for both accounts.                                                                      | [Archive tests](../tests/api/archive.test.ts) (BF-10) and goal tests (BF-07)              |

## Browser and security checks

Playwright is a future option. Start with these manual journeys and automate them once the UI stabilizes.

- Create an account, log in, save a skill with an initial goal, reload, complete the goal and verify persistence. Log out and confirm the next account starts with its own data. Passed with session expiry, revocation and a forged cookie in the BF-12 browser check on 2026-12-22.
- Fail a nested save, verify the draft survives, retry and confirm a single saved skill. Passed in the BF-08 browser check on 2026-12-22 (see [Roadmap](ROADMAP.md)). Archive and restore a skill on a narrow viewport (BF-11 browser check).

Map the [security acceptance checks](SECURITY.md) to the lowest layer that can demonstrate them. The [BF-12 record](SECURITY.md#bf-12-verification-record-2026-12-22) states which ones have local evidence. Some checks require deployed configuration or future controls.

| ID     | Evidence to collect                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-01 | API rejects the previous session after logout and expiration. Browser can sign in again with a stale cookie.                                                                   |
| SEC-02 | Two synthetic accounts see only their own lists, archive entries and totals. Foreign and missing lookups both return 404.                                                      |
| SEC-03 | Intended browser writes succeed and rejected requests leave data unchanged ([request integrity tests](../tests/api/request-integrity.test.ts), BF-14).                         |
| SEC-04 | API rejects disallowed fields and invalid types. Browser renders user text literally.                                                                                          |
| SEC-05 | Configured limit and recovery with a controlled clock and shared counters ([data](../tests/data/auth-throttle.test.ts) and [API](../tests/api/throttle.test.ts) tests, BF-15). |
| SEC-06 | Use the progression, concurrency and rollback cases above.                                                                                                                     |
| SEC-07 | Check response field allowlists, redacted logs and cache behavior after account switching.                                                                                     |
| SEC-08 | Verify HTTPS, cookies, headers and database permissions in an authorized staging environment. Local dev cannot establish these properties.                                     |

## CI, coverage and definition of done

**Today.** The [test workflow](../.github/workflows/test.yaml) runs on pushes and pull requests targeting `main` or `dev`. It provisions PostgreSQL 16, sets both URLs, uses Node 22, installs dependencies, generates the client, applies migrations to the `beetforge_test` service database and runs `pnpm test`, which covers both the unit and API projects. The [lint and typecheck workflow](../.github/workflows/lint.yaml) runs on the same events: it installs with the frozen lockfile and placeholder database URLs (no connection), then runs `pnpm lint` and `pnpm typecheck` (BF-22). On 2026-12-22 neither `main` nor `dev` had branch protection or rulesets, so no job is required to merge.

**Proposed merge checks.** Run lint, application type checking, unit tests and isolated API tests for both target branches. Add a production build before release and a browser smoke test when available. The application [tsconfig](../tsconfig.json) excludes tests; `pnpm typecheck` also checks them through [tsconfig.test.json](../tsconfig.test.json). Lint, type checking and both test projects run in CI since BF-22; a production build and branch protection are not set up.

**Coverage.** No coverage percentage is enforced here. Start with the behaviors above. When coverage tooling is added, measure branch coverage for progression, ownership and state changes. Review missed branches in changed code before setting a numerical threshold. Exclude generated Prisma code from application coverage.

A change is ready when the relevant checks pass, failure behavior is covered, the diff contains no credentials or unrelated work and updated contracts match the code. Report skipped checks and reasons. A declared test, a source review and a passing runtime test are different evidence.
