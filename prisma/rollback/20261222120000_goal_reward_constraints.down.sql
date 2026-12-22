-- Rollback for migration 20261222120000_goal_reward_constraints (BF-07).
--
-- Not applied by Prisma. Run manually, in one transaction, with approval.
-- Drops the integrity constraints only. Backfilled rewards stay: they are
-- indistinguishable from earned ones and the previous schema ignores them.
-- Roll the application back first: pre-BF-07 code completes goals without
-- a reward, which these constraints reject.

BEGIN;

ALTER TABLE "Goal"
  DROP CONSTRAINT "Goal_reward_pair_check",
  DROP CONSTRAINT "Goal_reward_xp_positive_check",
  DROP CONSTRAINT "Goal_completed_reward_check",
  DROP CONSTRAINT "Goal_open_completed_at_check";

DELETE FROM "_prisma_migrations"
WHERE "migration_name" = '20261222120000_goal_reward_constraints';

COMMIT;
