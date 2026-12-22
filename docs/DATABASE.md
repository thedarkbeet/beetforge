# PostgreSQL data model

[Contributor guide](../AGENTS.md) · [Architecture](ARCHITECTURE.md) · [Progression](GAMIFICATION.md) · [Database setup](DEVELOPMENT.md)

## What is in the repository

Reviewed against [schema.prisma](../prisma/schema.prisma) and the committed [migrations](../prisma/migrations/) on 2026-12-21; the BF-15 throttle table was added on 2026-12-22. No deployed database was inspected. The second diagram is the target model: BF-05 added its columns and BF-07 writes `completedAt` and rewards. Archive columns are not written yet, and `Goal.userId` remains.

### Current relationships

```mermaid
erDiagram
    User ||--o{ Session : owns
    User ||--o{ Skill : owns
    User ||--o{ Goal : owns
    Skill ||--o{ Goal : contains
    User {
        string id PK
        string email UK
        string passwordHash
    }
    Session {
        string id PK
        string userId FK
        string tokenHash UK
        datetime expiresAt
    }
    Skill {
        string id PK
        string userId FK
        string skillName
        Rank rank
        int level
        int currentXp
        int nextLevelXp
        datetime archivedAt
    }
    Goal {
        string id PK
        string userId FK
        string skillId FK
        string goalName
        boolean isCompleted
        datetime completedAt
        Rank rewardRank
        int rewardXp
        datetime archivedAt
    }
```

The diagrams show selected fields. Prisma generates CUID strings for primary keys. Every model has `createdAt`. User, Skill and Goal also have `updatedAt`. The optional skill description is nullable. Rank is one of S, A, B or C. The database default is C. The skill creation handler currently falls back to B when the rank is omitted. The form requires a rank. Agree on one fallback before adding another writer.

| Migration                                 | Persistent guarantees                                                                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20260121182648_init`                     | Unique user email.                                                                                                                                                       |
| `20260123001609_sessions`                 | Unique session token hash and a required user reference.                                                                                                                 |
| `20260202004112_skills_goals`             | Rank enum, skills, goals, ownership references and indexes, including the session lookup indexes.                                                                        |
| `20261222032853_goal_rewards_and_archive` | Additive and nullable only: `Skill.archivedAt`, `Goal.completedAt`, `rewardRank`, `rewardXp`, `archivedAt`. No constraints yet.                                          |
| `20261222120000_goal_reward_constraints`  | Backfills missing rewards (BF-05 policy), then CHECK constraints: paired reward fields, positive XP, a reward on every completed goal, null `completedAt` on open goals. |
| `20261222180000_auth_throttle`            | Additive: the `AuthThrottle` table (BF-15) with `key` as primary key, `windowStart`, `count` and an index on `windowStart`. No relation to users.                        |

**AuthThrottle (BF-15).** One row per throttle counter, keyed by action, signal and a SHA-256 digest of the normalized email or client IP (`login:email:<hex>`), so no address is stored. [throttle.ts](../src/server/auth/throttle.ts) increments a counter with one atomic `INSERT … ON CONFLICT DO UPDATE` that restarts an expired window, and deletes rows older than the longest window (one hour) on each attempt. The table holds nothing worth backing up. Its [rollback](../prisma/rollback/20261222180000_auth_throttle.down.sql) drops it and the migration record; roll the application back first.

All four current foreign keys cascade on physical deletion. Deleting a user removes sessions, skills and goals. Deleting a skill removes its goals. Adding an archive timestamp alone does not protect rows from a SQL DELETE.

### Ownership gap

A goal points to a user and a skill independently. The database can accept a goal owned by Alice that refers to Bob's skill because both references exist. The current creation handler checks the parent first. The schema still allows inconsistent data from another writer. The list handler loads goals through skills. Since BF-12, goal PATCH requires both owner columns to match the session, so such a goal would be listed under its skill owner but neither account could change it. Goal creation locks the owned parent skill and writes the same owner to both columns.

Before changing ownership, run this read-only check on an authorized database copy. A nonzero count requires investigation. Never choose an owner automatically.

```sql
SELECT COUNT(*) AS mismatched_goals
FROM "Goal" AS g
JOIN "Skill" AS s ON s.id = g."skillId"
WHERE g."userId" <> s."userId";
```

## Proposed MVP model

Use the required skill relationship as the only ownership path for goals. This fits the current product rule that every goal belongs to exactly one skill. A goal lookup must include its parent owner's ID from the authenticated session. A goal ID by itself is insufficient.

```mermaid
erDiagram
    User ||--o{ Session : owns
    User ||--o{ Skill : owns
    Skill ||--o{ Goal : contains
    User {
        string id PK
        string email UK
    }
    Session {
        string id PK
        string userId FK
        string tokenHash UK
    }
    Skill {
        string id PK
        string userId FK
        Rank rank
        datetime archivedAt
    }
    Goal {
        string id PK
        string skillId FK
        boolean isCompleted
        datetime completedAt
        datetime archivedAt
        Rank rewardRank
        int rewardXp
    }
```

**Product decisions.** Archive and restore a skill as a unit. Preserve all prior credit. A rank change affects future awards only. Four credited goals still grant a level. The following column choices and reopening policy are implementation proposals.

| Field                                     | Meaning and write rule                                                                                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Skill.archivedAt`                        | Nullable. Set once on archive and clear on restore. Hide its goals through the parent filter without rewriting them.                                                       |
| `Goal.archivedAt`                         | Nullable. Records individual archival independently of the parent. An already archived goal remains archived when its skill returns.                                       |
| `Goal.isCompleted`                        | Keep as the flag that activates credit. Reopening sets it to false. Archival leaves it unchanged.                                                                          |
| `Goal.completedAt`                        | Nullable, server-assigned time of the latest active completion. Clear on reopen. Leave unknown historical times null. Never infer them from edits.                         |
| `Goal.rewardRank` and `Goal.rewardXp`     | Nullable pair. On first completion, copy the skill rank and the server's positive integer award. Preserve both across rank edits, archive and reopen.                      |
| `Skill.level`, `currentXp`, `nextLevelXp` | Existing stored values. Keep through rollout for comparison. Prefer deriving progress on reads once reconciled. Retire redundant columns only after all consumers migrate. |

### Reading progress

Scope all reads to the session user. For each skill, count completed goals and sum their frozen rewards, including individually archived completions. Coalesce an empty sum to zero. Treat a completed goal without a reward as a migration discrepancy. Never compute totals from the visible rows alone.

Use a grouped query for the user's skills instead of one query per row. Use the same calculation for a mutation response and a fresh dashboard load. Show level progress as goals toward four alongside total XP. A single XP denominator can misrepresent progress after a rank change.

| View                                      | Selection                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| Active skills                             | Owned skills with no archive timestamp                                          |
| Active goals                              | Owned, active parent and no goal archive timestamp                              |
| Skill progress, including archive preview | All completed goals of the owned skill, regardless of visibility                |
| Archived skills                           | Owned skills with an archive timestamp, with progress available for restoration |

Example using the [proposed rates](GAMIFICATION.md). Two C goals give 50 XP. Switch to S and finish two more for 250 XP total and level 2. Archive the first goal, archive the skill, then restore the skill. Three goals are visible, four are credited and 250 XP remain. Reopen the other C goal and 225 XP remain at level 1 with three credits. Repeating that goal restores 25 XP even though S is now selected. This proposed rule prevents repricing old work through repeated toggles.

### Writes and consistency

- Serialize rank edits, completions, reopening and archive changes on the owned skill. Check the latest parent and child state in the same transaction. If a completion races a rank change, the serial order decides which rate is frozen.
- A repeated set-state request changes nothing. Reject changes under an archived parent except restoration. Archiving an open goal grants no credit. No archive or restore operation creates an award.
- Enforce paired nullability of reward fields, positive XP when present, a reward for every completed row, and a null completion time for open rows. A reopened row can retain a dormant reward. Apply constraints after backfill. Protect immutable rewards in the write path.
- A separate XP ledger is unnecessary for this proposed MVP. One row represents one reversible credit. It cannot reconstruct every historical transition. If audit history, bonuses or manual adjustments become requirements, revisit an append-only event model with unique operation IDs.
- Physical deletion is a separate maintenance operation. Do not expose cascading deletes as normal archive actions. The existing user deletion path also removes archived data.

### Indexes

Retain unique email and token hash indexes and session indexes on user and expiration. Current skill and goal lookups have indexes on `Skill.userId`, `Goal.skillId` and `Goal.userId`. The last one goes away with its column. Candidate indexes for larger lists are `Skill(userId, archivedAt, createdAt)` and `Goal(skillId, archivedAt, createdAt)`. Check actual query plans on representative test data before adding them. An active-only index cannot cover the full credit calculation.

## Migration plan and verification

1. Resolve the Prisma version mismatch in [Development](DEVELOPMENT.md). Review migration status on an isolated copy, back up valuable data and verify recovery. Keep applied migrations intact.
2. Run the ownership check above. Inventory stored levels, XP and completed goal counts. The [seed script](../prisma/seed.ts) uses sample progress independent of its open goals. Preserve discrepancies for review.
3. Add nullable columns in a new migration. Keep legacy ownership fields and writes during transition. Update the [skill list](../src/app/api/skills/route.ts), goal creation, completion, seed and test fixtures to scope by parent. Test cross-account access before removing the redundant relation.
4. Historical reward rates cannot be inferred from the current rank. Preview an explicit mapping for existing completions and obtain approval before backfilling. Update only missing pairs. Quiesce conflicting writes or coordinate deployment so old code cannot create uncredited completions. Verify that a second pass changes nothing.
5. Compare old and new totals per skill. Resolve discrepancies before switching reads. Enforce constraints, then remove `Goal.userId` and `User.goals` in a separate migration once no old client depends on them. Keep legacy progress fields until rollback no longer requires them.
6. On a disposable database verify duplicate submissions, concurrent rank changes, a failed transaction, restoration of mixed archive states, cross-user denial and the worked example above. Rehearse rollback before deployment. Old clients cannot safely interpret archive flags, so disable incompatible writes during rollback.

## Reward backfill and rollout (BF-05)

Decided 2026-12-21:

- **Missing rewards.** A completed goal with neither reward field receives the current rank of its skill and that rank's rate. `completedAt` stays null. Rows with a reward, or with only half of one, are never modified.
- **Legacy progress.** Stored `level`, `currentXp` and `nextLevelXp` are discarded as a source of truth when reads switch to derived progress in BF-07. The columns and their values stay for comparison and rollback. They are never combined with backfilled credit.

The [backfill](../prisma/scripts/reward-backfill.ts) runs in one serializable transaction and refuses to start while any goal belongs to another user's skill or holds a partial reward pair. A second run changes nothing. The [CLI](../prisma/scripts/backfill-rewards.ts) targets `DATABASE_URL`, prints the host and database only, and previews per-skill legacy, current and projected progress. It writes only with `--apply`.

```sh
pnpm db:backfill-rewards           # read-only preview
pnpm db:backfill-rewards --apply   # requires approval and a backup
```

**Rollout (BF-07).** The constraints migration runs the same backfill as SQL before adding the constraints, so they cannot be applied to unrewarded completions. A partial reward pair makes it fail for manual review. Run `pnpm db:backfill-rewards` first to preview the effect. Deploy the BF-07 code together with the migration: old code completes goals without a reward, which the constraints reject. Its [rollback](../prisma/rollback/20261222120000_goal_reward_constraints.down.sql) drops only the constraints and requires rolling the code back first. Reads now derive progress in [progress.ts](../src/server/progress.ts). The seed creates completed goals with frozen rewards instead of legacy values.

**Rollback.** Old code ignores the new columns, so code can roll back without a schema change. The [rollback script](../prisma/rollback/20261222032853_goal_rewards_and_archive.down.sql) drops only the added columns and the migration record. It discards frozen rewards and archive states. Run it manually, with approval and a backup.

**Rehearsal (2026-12-21).** The full migration history applied to an empty scratch `_test` database. The [data project](../tests/data/reward-backfill.test.ts) seeds synthetic historical records in the test database and verifies the preview, mixed and frozen rewards, idempotence, both refusals with unchanged rows and the rollback script inside a rolled-back transaction. A read-only check of the development database found one user, eight skills, no completed goals and no ownership mismatches. Its stored levels are seed values that derived progress will replace.

## Database safety

The application uses `DATABASE_URL`. The [root CLI config](../prisma.config.ts) prefers `DIRECT_URL` when set. It is the only Prisma config. Verify the selected config, host and database name for both connections without displaying credentials. Never assume a local checkout targets a local database.

- Keep development, [integration tests](TESTING.md) and production isolated. Test cleanup deletes users and related rows.
- The seed script replaces the seed user's password and deletes their existing goals and skills. Use only disposable data.
- Never disclose connection strings or secrets. Do not reset a database, force a schema reset, delete Docker volumes or perform destructive maintenance without explicit authorization.
