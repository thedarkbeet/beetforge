# beetForge architecture

[Contributor guide](../AGENTS.md) · [Product](PRODUCT.md) · [API](API.md) · [Database](DATABASE.md) · [Progression](GAMIFICATION.md)

## Scope

Keep the MVP in one Next.js App Router application with one PostgreSQL database. The browser uses the existing HTTP API. A goal completion affects one skill, so its state and progress can be committed together in PostgreSQL. Splitting this operation across services would add failure modes without meeting a current product need.

The first two sections below describe `dev` after BF-08 on 2026-12-22. Later sections mark what BF-07 and BF-08 implemented and propose an incremental design for the remaining features. Rows and flows marked as proposed do not exist yet.

## Current ownership

| Concern                       | Entry point                                                                                                                                         | Responsibility today                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation and request policy | [Proxy](../src/proxy.ts)                                                                                                                            | Redirects by cookie presence between the signed-out pages and `/app`. Checks origin, media type and body size of every `/api/*` write (BF-14, BF-16). Sets a per-request nonce CSP on every page; the root layout calls `connection()`, so pages render per request instead of being prerendered (BF-17). |
| Identity                      | [Sessions](../src/lib/auth/sessions.ts)                                                                                                             | Looks up the session by token hash and checks expiry. An unknown or expired session expires the cookie (BF-12). Protected handlers call `getCurrentUser()`.                                                                                                                                               |
| Dashboard                     | [Dashboard page](../src/app/app/page.tsx)                                                                                                           | Loads the skill list, owns requests, derives the selected skill by ID and tracks pending goals and mobile panels.                                                                                                                                                                                         |
| Inputs                        | [Skill form](../src/components/add-skill-modal/add-skill-modal.tsx) and [goal list](../src/components/tasks-table/tasks-table.tsx)                  | Collect draft values and report interactions through callbacks. `TasksTable` displays goals.                                                                                                                                                                                                              |
| Display                       | [Skill table](../src/components/skills-table/skills-table.tsx) and [character](../src/components/character/character.tsx)                           | Skill rows and the goal panel show derived progress from the API. The character shows the account summary (BF-11).                                                                                                                                                                                        |
| Shared types                  | [Rank types](../src/entities/rank/types.ts), [tokens](../src/entities/rank/tokens.ts) and [character summary](../src/entities/character/summary.ts) | Skill, goal and form types currently share a file with Rank. Tokens map rank letters to colors and difficulty wording. `summarizeCharacter` derives the summary from server progress.                                                                                                                     |
| HTTP and persistence          | [Skill handlers](../src/app/api/skills/route.ts), `src/app/api/skills/[skillId]/goals/route.ts`, `src/app/api/goals/[goalId]/route.ts`              | Validate requests, scope access and issue Prisma queries directly.                                                                                                                                                                                                                                        |
| Database                      | [Prisma client](../src/lib/prisma.ts) and [schema](../prisma/schema.prisma)                                                                         | PrismaPg connects to PostgreSQL. User, Session, Skill and Goal are persisted.                                                                                                                                                                                                                             |

## Three request paths today

**Load.** The dashboard fetches `GET /api/skills` on mount. The handler scopes the query to the authenticated user and includes nested goals. The dashboard stores the result once and derives `selectedSkill` from `selectedSkillId`. Keep this pattern so an updated list cannot leave an independent selection object stale.

**Create.** The modal requires a name, description, rank and at least one goal. The API permits a skill without goals. The page sends the skill and its goals in one `POST /api/skills`; [create-skill](../src/server/skills/create-skill.ts) validates the whole draft, then saves it in one nested write (BF-08). The modal stays open with its draft until the save is confirmed. A rejected field, such as `goals[1].goalName`, is mapped back to its input, marked `aria-invalid` and focused. A lost response is reconciled with `GET /api/skills` before the error is shown and again before the next create, so an unchanged resubmission is not saved twice. `TasksTable` adds a goal to the selected skill through `POST /api/skills/:skillId/goals` with the same reconciliation, keeping the typed name on failure.

**Complete.** A checkbox calls `toggleGoal`, which sends the desired state as `{"isCompleted": boolean}` and tracks the goal ID while waiting. [update-goal](../src/server/goals/update-goal.ts) checks that the goal and its parent skill belong to the user, locks the skill row, freezes the reward on the first completion and returns the committed goal with derived progress (BF-07). The page renders that result. Repeating the same state changes nothing, so a retry cannot undo the first request. After a failed or uncertain request the page reloads the list.

**Edit** (BF-09). The pencil in the goals header opens `EditSkillDialog`, which sends only changed fields to `PATCH /api/skills/:skillId` and explains that a new rank affects future goals only. The pencil on a goal row renames it inline. Edits are idempotent, so after an uncertain result the page reloads the list and the user repeats the change.

**Summary and feedback** (BF-11). The page loads `/api/auth/me` for the email and passes `summarizeCharacter(skills)` to the character panel. Credit comes from each skill's `progress`, never from the visible goal count. A failed initial load shows a retry; a failed checkbox save shows a dismissible message after the list is reloaded; forms keep their own inline errors.

**Archive** (BF-10). The dashboard loads `GET /api/skills?scope=all` and splits active from archived skills. Archive buttons on goal rows and in the goals header open `ConfirmDialog`, which explains that completed work keeps its XP before sending `{"archived": true}`. An archived goal leaves `skill.goals`; its credit stays in the returned `progress`. Archived skills move to a collapsible section in the skills panel with a Restore button; they are read-only and not selectable. The server applies archive commands in `update-goal.ts` and `update-skill.ts` under the same skill row lock as completions.

## Proposed boundaries for the MVP

Add these files only as their use cases are implemented. Keep simple reads in route handlers while they remain easy to understand.

| Proposed location                   | Owns                                                                                                                                          | Keep outside                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/app/app/use-dashboard.ts`      | Dashboard requests, pending state, error recovery and refreshing stale data when the page becomes unwieldy                                    | XP calculations and database access                              |
| `src/app/api/**/route.ts`           | Session lookup, runtime input validation, HTTP status and response mapping                                                                    | Level formulas and multi-step write orchestration                |
| `src/server/goals/update-goal.ts`   | Implemented (BF-07, BF-09, BF-10). Ownership checks, skill row lock, one goal command (complete, rename or archive), frozen reward and result | React state and HTTP response objects                            |
| `src/server/skills/update-skill.ts` | Implemented (BF-09, BF-10). Skill edit and archive validation and the locked update                                                           | React state and HTTP response objects                            |
| `src/server/skills/skill-view.ts`   | Implemented (BF-09). Shared `SkillView` reads with derived progress                                                                           | Writes                                                           |
| `src/server/goals/new-goal.ts`      | Implemented (BF-08). NewGoal validation shared by both create routes                                                                          | Database access                                                  |
| `src/server/progress.ts`            | Implemented (BF-07, BF-10). Grouped queries from completed goals to derived progress and archived credits per skill                           | Legacy stored level and XP fields                                |
| `src/server/skills/create-skill.ts` | Implemented (BF-08). Validate the whole draft and save the skill plus initial goals together                                                  | Dialog state and separate browser requests for each initial goal |
| `src/server/goals/create-goal.ts`   | Implemented (BF-12). Adds a goal under the owned skill's row lock, after the ownership and archive checks                                     | React state and HTTP response objects                            |
| `src/server/auth/credentials.ts`    | Implemented (BF-12). Credential validation shared by registration and login                                                                   | Hashing, sessions and database access                            |
| `src/entities/progression/rules.ts` | Implemented (BF-06). Pure functions from credited goals and their saved rewards to level, bar and XP                                          | Prisma, cookies, network calls and UI color tokens               |

Use plain TypeScript functions. Call Prisma from the server operation that owns the transaction. Pass its transaction client to any helper that writes related records. A separate repository interface adds little while there is one persistence implementation.

Keep server modules out of the client import graph. Share only browser-safe types and pure functions. As types change, separate goal and skill shapes from rank presentation. A form draft may include unsaved goals. A response should include only the fields needed by the screen. Validate external input at runtime even when TypeScript types exist.

## Completion flow

Implemented in BF-07 as shown below. Progress is derived from completed goals on every read; nothing stored is updated.

```mermaid
sequenceDiagram
    participant UI as Dashboard
    participant HTTP as Route handler
    participant Op as Goal operation
    participant DB as PostgreSQL
    UI->>HTTP: Set desired completion state
    HTTP->>HTTP: Validate session and input
    HTTP->>Op: User ID, goal ID, desired state
    Op->>DB: Begin transaction and serialize skill writes
    Op->>DB: Recheck ownership and current goal state
    alt Already in desired state
        Op->>DB: Read current progress
    else Valid change
        Op->>DB: Save state and freeze the first reward
        Op->>DB: Derive progress from credited goals
    end
    Op->>DB: Commit
    Op-->>HTTP: Saved goal, progress and change flag
    HTTP-->>UI: Reconcile the affected skill
```

1. Send an explicit target such as `{"isCompleted":true}` (done in BF-07, covered by the [goal API tests](../tests/api/goals.test.ts)). A missing state must never silently toggle a goal.
2. Obtain identity from the server session. Recheck that the user owns both the goal and its parent skill. Abort without writes on an invalid relationship or an archived goal. Keep errors consistent with the [security rules](SECURITY.md).
3. Coordinate all writes affecting the same skill, including checked creation, reopening and archival. One option is to lock the owned parent skill row first, then re-read the goal within the transaction. Different goals on one skill can otherwise overwrite each other's progress. A failed write rolls back the entire operation.
4. Reconcile the affected goal and skill from the committed response. Show reward feedback only for a real transition. If requests overlap, refresh the skill after pending writes settle or use a revision check. A late response must not overwrite newer progress.
5. On failure, keep the last confirmed state and offer retry. If a response is lost, reload the saved state before retrying. Repeating a desired state is safe only while a newer opposite intent has not superseded it.

## Progress and archive invariants

Follow [Gamification](GAMIFICATION.md) for the reward schedule and open decisions. Count completed goals for levels and sum their recorded awards for XP. Rank changes apply only to future awards. Keep legacy level and XP fields for comparison until existing data has been reconciled. Use credited goals out of four for the proposed progress bar. Do not overwrite historical values during a read.

| Question                                  | Records to consider                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Which goals appear in active work?        | All unarchived goals belonging to the selected skill.                                                                           |
| Which goals contribute to skill progress? | All completed goals belonging to that skill, including archived completions.                                                    |
| What does the character show?             | Active skills (plus an archived count), all completed goals with an archived subtotal, and open goals in active skills (BF-11). |

For example, four completed goals put a skill at level 2. Archiving one leaves three visible goals and four credits. Reopening another leaves three credits and returns the skill to level 1. Counting the visible list would incorrectly remove credit at archive time.

Treat archiving and reopening as separate commands. Archive a skill through its parent flag and preserve child archive states on restoration. Never use cascading deletion for this action. See the [database proposal](DATABASE.md) for historical data handling. Keep the MVP free of a global XP counter.

## Skill creation flow

Implemented in BF-08 (see **Create** above). Submit the skill draft and initial goals in one request. Validate the complete draft before writing. Save the parent, its goals and any agreed initial credit in one transaction. Return the saved skill with server-generated IDs. Keep the existing single-goal endpoint for later additions.

Keep the form open and preserve inputs on failure. Close it only after confirmation. If the server committed but the browser lost the response, reconcile before retrying. Use a stable request identifier if creation is ever retried automatically; the dashboard does not retry creates. A transaction prevents partial writes but cannot identify a repeated create request by itself.

## Conventions and dependency choices

- Keep React state local. Use props and callbacks for the adjacent skill and goal panels. Consider Zustand when unrelated screens need the same client-only state. Keep the server authoritative for saved progress.
- Use the existing Tailwind, Radix and [UI primitives](../src/components/ui/). Preserve keyboard access, visible focus, mobile panels, loading and empty states. Show rank letters alongside colors. Keep RPG styling and level feedback legible.
- The visual style is "Pixel Hearth", a single dark theme. Its colors, square radius and hard shadows are CSS variables in [`globals.css`](../src/app/globals.css); use those utilities (`bg-card`, `border-input`, `shadow-panel`, `bg-rank-s`…) instead of raw palette classes. Frames and separators are 2px. Pixelify Sans (`font-pixel`) is for headings, buttons, tabs and rank letters only; body text and inputs use Geist, numbers use Geist Mono. Reuse [`RankBadge`](../src/components/rank-badge/rank-badge.tsx), [`ProgressBar`](../src/components/progress-bar/progress-bar.tsx) and [`Brand`](../src/components/brand/brand.tsx) rather than restyling them inline. The character avatar is a CSS placeholder (`.pixel-avatar`) until the character is defined.
- Follow strict TypeScript and the repository ESLint configuration. [TypeScript aliases](../tsconfig.json) resolve `@/` from the repository root. Existing imports use `@/src/...`. Check [component generator settings](../components.json) before generating UI because its aliases omit `src`.
- Keep REST and the current Next.js deployment. Revisit NestJS if a separately deployed backend becomes necessary. Consider Zod when shared input validation starts to drift. The current flows require no additional service, cache or global store.
- Consult [Development](DEVELOPMENT.md) before installing dependencies. Prisma CLI and client are pinned to the same 7.x version. The root [Prisma config](../prisma.config.ts) prefers `DIRECT_URL` over `DATABASE_URL`, while the application uses `DATABASE_URL`. Verify the target before any database work.

## Safe implementation order

1. Resolve the toolchain mismatch separately. Establish a clean baseline with a disposable database.
2. Agree on open data policies and document the schema and API changes. Add pure progression tests. The [Vitest configuration](../vitest.config.ts) has a `unit` project that runs without a Next.js server or database.
3. Implement explicit completion and archived credit with transaction tests. Switch the dashboard callers and update the API reference together. Verify retries, two simultaneous completions, rollback and cross-account isolation.
4. Move initial creation into one operation. Test a failed child write and a lost response. Replace character placeholders with the agreed summary and verify it after reload. Steps 1–4 are done (BF-01 to BF-11).

See [Testing](TESTING.md) for isolation requirements. Keep feature status in the [roadmap](ROADMAP.md).
