-- AlterTable
ALTER TABLE "Goal" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "rewardRank" "Rank",
ADD COLUMN     "rewardXp" INTEGER;

-- AlterTable
ALTER TABLE "Skill" ADD COLUMN     "archivedAt" TIMESTAMP(3);
