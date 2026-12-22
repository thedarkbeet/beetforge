# beetForge roadmap

[Contributor guide](../AGENTS.md) · [Product and MVP](PRODUCT.md) · [Architecture](ARCHITECTURE.md)

**Next task: BF-10.** Archive goals and skills without losing credit, and restore a skill with its goals' visibility intact. The first product milestone is a private MVP for two separate accounts. A user should be able to return after a week, find the next goal and trust the progress they see.

## Baseline

Development started in January 2026 and resumed in December. Reviewed on 2026-12-21 against local `dev` at `c161eaa` plus working-tree changes. The [manifest](../package.json) says 0.1.0. All later version numbers below are planning labels. No release, deadline or deployment is implied.

| Area         | Evidence in the checkout                                                                                                                    | Remaining work                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Environment  | Next.js, TypeScript, Docker Compose, PostgreSQL and three Prisma migrations exist. The working tree pairs Prisma CLI 8 RC with v7 packages. | Prove installation and launch on a clean checkout.                             |
| Accounts     | Registration, login, logout, session lookup and page redirects exist.                                                                       | Verify expiry, revocation and cross-account behavior across the full workflow. |
| Dashboard    | Responsive skill and goal panels support selection, atomic creation with initial goals and adding a goal later (BF-08).                     | Replace [character placeholders](../src/components/character/character.tsx).   |
| Progress     | Explicit completion freezes rewards and the [API](API.md) derives skill progress (BF-07).                                                   | Archive and restore, rank edits and the character summary.                     |
| Verification | Vitest API suites, GitHub Actions, ESLint and Husky exist.                                                                                  | Establish a passing baseline. Add independent rule tests and release evidence. |

## How to use this plan

- **P0** blocks a safe baseline or risks incorrect data or account access. Resolve it before the dependent work.
- **P1** is required for the private MVP. **P2** is a follow-up candidate after pilot feedback. **P3** is an idea with no delivery commitment.
- Pick an unchecked task whose dependencies are complete. Within a milestone, work on ready P0 items first. A checkbox records verified behavior. Attach the relevant test, PR or dated manual result when checking it off.
- Keep product decisions in the linked specifications. A roadmap entry alone does not authorize code changes, data operations or deployment.

## 0.1.1 — Restore the baseline

- [x] **BF-01 · P0 · Dependency compatibility** — Prisma packages are pinned to a compatible 7.x set (see the [Prisma 7 guide](DEVELOPMENT.md#recover-the-prisma-7-baseline)). Frozen install, schema validation and client generation pass. Keep a Prisma 8 port separate.
- [x] **BF-02 · P0 · Database isolation** — Compose `postgres-test` service (profile `test`, `127.0.0.1:55432`, tmpfs). A fail-closed [guard](../tests/helpers/db-guard.ts) runs before server start, cleanup and test migrations; it rejects missing, mismatched, non-`_test` and non-local targets (10 unit cases). The nested Prisma config was removed. Migrations applied to `beetforge_test` on 2026-12-21. See [Testing](TESTING.md).
- [x] **BF-03 · P0 · Baseline evidence** — After BF-02, run lint, application type checks, the API suite and a production build. Fix fixture ordering so login and goal cases pass individually. Follow the [smoke test](DEVELOPMENT.md#smoke-test). Record any platform-specific blocker.
  - 2026-12-21, Windows 11, Node 26.8.1: `pnpm lint`, `pnpm typecheck` (application and tests), `pnpm test:unit` and `pnpm build` pass. Fixture ordering removed from all three API files. Fixed blocker: the test server spawned `pnpm.cmd` without a shell, which fails with `spawn EINVAL` on Windows; it now runs the Next.js CLI with the current Node binary. Readiness now requires a JSON 401 from `/api/auth/me`.
  - 2026-12-21: `pnpm test` passes 44/44 (unit 10, API 34) against `127.0.0.1:55432/beetforge_test`. Previously order-dependent cases (login, `/me`, goal reopen, goal `skillId`, skills list) pass when run alone. The test database holds no rows after the runs. The local `next dev` must be stopped first because a second dev server cannot acquire `.next/dev/lock`.
  - 2026-12-21 browser smoke test passed. It surfaced the precheck button in the add-skill form, which completed goals at creation. Removed per BF-04 together with the follow-up PATCH in the dashboard; a regression case proves new goals are created open (45/45).

**Exit check:** From a clean checkout, register, log in, create a skill and goal, toggle it once, reload and log out. Repeat the API suite without changing the development account. Document the working versions and results.

## 0.2.0 — Make progress reliable

- [x] **BF-04 · P1 · Resolve reward and display policy** — Decided 2026-12-21 and recorded with a worked example in [Gamification](GAMIFICATION.md#reward-and-display-policy-bf-04-decided-2026-12-21): C/B/A/S = 25/50/75/100 XP, frozen first reward across reopening, no completed goals at creation, archived completions counted with a subtotal.
- [x] **BF-05 · P0 · Prepare data changes** — After BF-03 and BF-04, follow the [migration plan](DATABASE.md). Rehearse an additive migration on synthetic historical records. Check ownership, preview differences in prior totals and agree on missing reward values. Verify a second backfill changes nothing. Preserve rollback options. No live backfill is authorized here.
  - 2026-12-21: nullable migration `20261222032853_goal_rewards_and_archive`, [backfill](../prisma/scripts/reward-backfill.ts) with preview and `--apply`, and a [rollback script](../prisma/rollback/20261222032853_goal_rewards_and_archive.down.sql). Decided: missing rewards use the current skill rank; legacy stored progress is replaced by derived progress in BF-07. The [data rehearsal](../tests/data/reward-backfill.test.ts) passes 6/6 and `pnpm test` passes 98/98. Full migration history applied to an empty scratch database. Migration applied to the development database with approval; the backfill preview there shows no completed goals, no ownership mismatches and nothing to update. No backfill was applied. Constraints, the second backfill run and the seed update move to BF-07. See [Database](DATABASE.md#reward-backfill-and-rollout-bf-05).
- [x] **BF-06 · P1 · Pure progression rules** — After BF-01 and BF-04, add a unit suite that runs without Next.js or a database. Verify 0, 3, 4, 5, 16 and 36 credits, mixed ranks and reversal at a level boundary. Count credited goals for levels and sum saved awards for XP.
  - 2026-12-21: [`src/entities/progression/rules.ts`](../src/entities/progression/rules.ts) exports `XP_BY_RANK`, `GOALS_PER_LEVEL`, `computeProgress` and `goalsToReach`. [47 unit cases](../tests/unit/progression.test.ts) cover 0/3/4/5/16/17/36 credits at every rank, mixed ranks, the GAMIFICATION worked example, reversal at each threshold up to level 10 and invalid input. `pnpm test:unit` passes 57/57. Nothing calls the rules yet; BF-07 wires them into the API.
- [x] **BF-07 · P0 · Explicit completion** — After BF-05 and BF-06, ship the [new PATCH behavior](API.md), both dashboard callers and tests together. Reject ambiguous requests. Check ownership, serialize changes to the same skill, and return committed progress. Prove that a duplicate completion grants one reward and failed writes leave both records unchanged.
  - 2026-12-21: `PATCH /api/goals/:goalId` accepts only `{"isCompleted": boolean}` and returns `GoalResult`. [set-completion](../src/server/goals/update-goal.ts) (since BF-09 `update-goal.ts`) checks ownership through the parent skill, locks the skill row, freezes the reward once and derives progress. The skill list and create response return `progress` instead of legacy fields. The dashboard sends the desired state and reloads after a failure. Migration `20261222120000_goal_reward_constraints` backfills, then adds CHECK constraints. The seed uses frozen rewards. API tests cover rejected bodies, the level boundary in both directions, an unchanged second skill, frozen rewards after a rank change, duplicate and concurrent completions, a row-lock wait that fails without the lock, and a forced write failure. `pnpm test` passes 122/122. `pnpm build` passes. Applied to the development database with approval after a clean backfill preview (nothing to update); all four constraints are present. 2026-12-21 browser exit check passed (headless Chrome against `next dev` and the development database, fresh account): the fourth B completion shows level 2, 0/4, 200 XP after reload; reopening it shows level 1, 3/4, 150 XP after reload; completing it again restores level 2 and 200 XP; a second C skill stays at level 1, 25 XP. The dashboard sent only explicit `isCompleted` bodies, the browser logged no errors and each completed goal stores one frozen reward.

**Exit check:** Complete a fourth goal, reload and see level 2. Reopen it to return to level 1. Repeat the same desired state twice and verify the second request grants no extra credit. Confirm that another skill is unchanged.

## 0.3.0 — Finish the daily workflow

- [x] **BF-08 · P1 · Save and resume** — After BF-07, save the skill and initial goals atomically. Keep the form open with its draft on failure. Identify the invalid goal and reconcile a lost response before retrying. Allow adding a goal to an existing skill on a later visit.
  - 2026-12-22: `POST /api/skills` accepts `goals` and saves the draft in one nested write through [create-skill](../src/server/skills/create-skill.ts); goals keep draft order. Both create routes share [NewGoal validation](../src/server/goals/new-goal.ts), reject `isCompleted` and unknown fields with 400 `INVALID_INPUT` and name the `field` (previously the goal route ignored `isCompleted`). The add-skill modal closes only after a confirmed save, highlights and focuses the rejected input and uses a counter instead of `Date.now()` for draft goal IDs. The dashboard reconciles a lost create response with `GET /api/skills` before reporting it and before the next create. `TasksTable` adds a goal to the selected skill. API tests cover draft order, seven invalid-draft shapes with nothing stored, a forced third-goal insert failure that rolls back the skill and earlier goals followed by a single-skill retry, and rejected `isCompleted` on the goal route. `pnpm lint`, `pnpm typecheck`, `pnpm build` and `pnpm test` (136/136) pass.
  - 2026-12-22 browser check (headless Chrome against `next dev` on the test database, fresh account, 13/13): a server-rejected `goals[1].goalName` keeps the dialog and draft and focuses goal 2 with nothing stored; a lost response with the server unreachable keeps the draft, and resubmitting reconciles to one skill with one POST; a lost response with the server reachable closes the form with one skill; after reload a goal added to the existing skill persists and a failed addition keeps the typed name. No browser errors. The test account was removed afterwards.
- [x] **BF-09 · P1 · Edit skills and goals** — After BF-07, support renaming, description edits and rank changes. Explain rank difficulty in the selector. Changing rank affects future awards only. Verify past rewards after reload.
  - 2026-12-22: `PATCH /api/skills/:skillId` edits name, description and rank through [update-skill](../src/server/skills/update-skill.ts) under the skill row lock and returns `{ skill, changed }`. `PATCH /api/goals/:goalId` now takes exactly one command; `{"goalName"}` renames without touching credit ([update-goal](../src/server/goals/update-goal.ts), renamed from `set-completion.ts`). The rank selector shows the difficulty wording from [Product](PRODUCT.md) with XP per goal and a hint. `EditSkillDialog` warns that a new rank affects future goals only; goal rows rename inline. [Edit tests](../tests/api/edit.test.ts) cover 401/404, seven rejected patches, partial edits and unchanged repeats, 409 on an archived skill, rename keeping credit, and a B→S change where the old goal keeps 50 XP after reopening while a new one earns 100 (150 XP after reload). The former rank-change test now uses the API. `pnpm lint`, `pnpm typecheck`, `pnpm build` and `pnpm test` (153/153) pass.
  - 2026-12-22 browser check (test database, fresh account, 10/10): the selector lists all four difficulties with XP; changing B→S shows the future-only notice and keeps 50 XP; the next completion shows 150 XP; Escape cancels a rename, a blank rename is rejected in place, a rename keeps the checkmark; everything persists after reload; no browser errors.
- [ ] **BF-10 · P1 · Archive and restore** — After BF-07, archive goals individually and restore an archived skill with prior child visibility intact. Preserve earned credit, reject edits under an archived parent and explain the effect before archiving. Do not use physical deletion for routine removal.
- [ ] **BF-11 · P1 · Character and feedback** — After BF-08, BF-09 and BF-10, replace sample values with the signed-in account's summary. Show goals toward the next skill level and earned XP separately. Show loading, empty and failure states. Verify changes on mobile and with a keyboard.

**Exit check:** Create two skills and finish one goal. The summary shows two skills and one completion. Add another goal after signing back in. Archive a completed goal, archive its skill, then restore the skill. The individually archived goal stays hidden and its credit survives.

## 0.4.0 — Private MVP

- [ ] **BF-12 · P0 · Account isolation and integrity** — After BF-11, run two-account checks covering reads, writes, counts, archives and restored data. Verify expired sessions, logout, rejected input, duplicate requests and concurrent writes. Review the [security checks](SECURITY.md) and record which controls were actually verified.
- [ ] **BF-13 · P1 · Release rehearsal** — After BF-12, run the full [test plan](TESTING.md) relevant to the pilot, check the build and walk through the matrix below from a clean local setup. Record the commit, date, environment and outcome for each row. Resolve all P0 and P1 failures before marking the MVP ready.

### MVP acceptance matrix

These rows correspond to the nine [product scenarios](PRODUCT.md#acceptance-scenarios). Initially all are unverified. Replace each status with a result and evidence when exercised.

| Scenario               | Evidence required                                                                 | Status                                                  |
| ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| First visit            | BF-08, BF-11 — new account saves a first goal without fictional progress          | Pending                                                 |
| Return visit           | BF-08 — sign back in, find prior goals and add one to the same skill              | Pending                                                 |
| Complete a goal        | BF-07 — repeated request yields one persisted award                               | Pending                                                 |
| Reach a level          | BF-06, BF-07 — fourth credit raises the level without changing a second skill     | Pending                                                 |
| Read the dashboard     | BF-11 — account totals and rank explanation match stored work                     | Pending                                                 |
| Correct a mistake      | BF-07 — reopening reverses the correct award without repeat credit                | Pending                                                 |
| Manage entries         | BF-09, BF-10 — edits preserve old XP and restore preserves archive state          | Pending                                                 |
| Recover a partial save | BF-08 — invalid child leaves no partial draft in storage, retry creates one skill | Verified 2026-12-22 (BF-08 API tests and browser check) |
| Switch accounts        | BF-12 — second account cannot see or modify the first account's records           | Pending                                                 |

**Release boundary:** A private MVP can be evaluated locally. Before exposing the service publicly, complete the environment-specific security checks including SEC-08, verify backup restoration, monitoring and rollback, and document deployment. Treat unresolved privacy or data-loss risks as blockers for any environment they affect.

## After the pilot

Ask both users what made it difficult to return to a skill. Pick one improvement tied to an observed problem.

| Priority | Candidate                                                                   | Evidence that justifies it                                                                          |
| -------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| P2       | Habits, recurrence, deadlines and streaks                                   | Users repeatedly recreate the same activity or miss time-bound goals.                               |
| P2       | Progress history, charts and weekly summaries                               | Users cannot tell what changed since the last visit. Define history retention before adding charts. |
| P2       | Browser automation and CI expansion                                         | Stable critical journeys regress or manual checks become costly.                                    |
| P3       | Global character level, achievements, profile customization and skill trees | The core loop works and users want broader milestones.                                              |
| P3       | Notifications, offline support and PWA                                      | Pilot feedback shows missed sessions or connectivity issues.                                        |

Keep the MVP usable without these additions. Revisit priorities after the pilot rather than assigning speculative dates.
