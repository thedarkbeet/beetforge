-- BF-07: freeze missing rewards, then enforce reward and completion integrity.

-- Backfill (BF-05 policy, approved 2026-12-21): a completed goal with neither
-- reward field receives its skill's current rank and that rank's rate. Rows
-- with a reward or a partial pair are untouched; a partial pair makes the
-- constraints below fail, so the migration stops for manual review.
-- Preview with `pnpm db:backfill-rewards` before applying. Idempotent.
UPDATE "Goal" AS g
SET "rewardRank" = s."rank",
    "rewardXp" = CASE s."rank"
      WHEN 'S' THEN 100
      WHEN 'A' THEN 75
      WHEN 'B' THEN 50
      WHEN 'C' THEN 25
    END
FROM "Skill" AS s
WHERE s."id" = g."skillId"
  AND g."isCompleted"
  AND g."rewardRank" IS NULL
  AND g."rewardXp" IS NULL;

-- Reward fields are set together.
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_reward_pair_check"
  CHECK (("rewardRank" IS NULL) = ("rewardXp" IS NULL));

-- A reward is a positive amount.
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_reward_xp_positive_check"
  CHECK ("rewardXp" IS NULL OR "rewardXp" > 0);

-- Every completed goal carries its frozen reward.
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_completed_reward_check"
  CHECK (NOT "isCompleted" OR "rewardXp" IS NOT NULL);

-- Open goals have no completion time.
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_open_completed_at_check"
  CHECK ("isCompleted" OR "completedAt" IS NULL);
