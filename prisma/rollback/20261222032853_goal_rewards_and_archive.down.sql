-- Rollback for migration 20261222032853_goal_rewards_and_archive (BF-05).
--
-- Not applied by Prisma. Run manually, in one transaction, only with explicit
-- approval and after backing up the dropped columns. Dropping them discards
-- frozen rewards, completion times and archive states: restoring the migration
-- later requires the reward backfill again, and archived rows become visible.
--
-- Old application code ignores these columns, so rolling back the code alone
-- does not require this script. Use it only to restore the previous schema.

BEGIN;

ALTER TABLE "Goal"
  DROP COLUMN "archivedAt",
  DROP COLUMN "completedAt",
  DROP COLUMN "rewardRank",
  DROP COLUMN "rewardXp";

ALTER TABLE "Skill" DROP COLUMN "archivedAt";

DELETE FROM "_prisma_migrations"
WHERE "migration_name" = '20261222032853_goal_rewards_and_archive';

COMMIT;
