/**
 * Reward backfill CLI (BF-05). Preview by default; writes only with --apply.
 *
 *   pnpm db:backfill-rewards           # read-only preview
 *   pnpm db:backfill-rewards --apply   # fill missing rewards, then re-preview
 *
 * Targets DATABASE_URL, like the application. Back up valuable data and get
 * approval before --apply. Never prints credentials.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";

import type { BackfillPreview } from "./reward-backfill";

import { PrismaClient } from "../../src/generated/prisma/client";
import { applyRewardBackfill, previewRewardBackfill } from "./reward-backfill";

/* eslint-disable no-console */

function describeTarget(url: string): string {
  const parsed = new URL(url);
  return `${parsed.hostname}:${parsed.port || "5432"}${parsed.pathname}`;
}

function printPreview(preview: BackfillPreview): void {
  console.log(`Ownership mismatches: ${preview.mismatchedGoals}`);
  console.log(`Partial reward pairs: ${preview.partialRewards}`);
  console.log(`Completed goals without reward: ${preview.pendingGoals}`);
  console.table(preview.skills.map(skill => ({
    skill: skill.skillId,
    rank: skill.rank,
    legacy: `L${skill.legacy.level} ${skill.legacy.currentXp} XP`,
    completed: skill.completed,
    missing: skill.missingRewards,
    before: `L${skill.before.level} ${skill.before.totalSkillXp} XP`,
    after: `L${skill.after.level} ${skill.after.totalSkillXp} XP`,
  })));
}

async function main() {
  // eslint-disable-next-line node/no-process-env
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl)
    throw new Error("DATABASE_URL is not set");

  const apply = process.argv.includes("--apply");
  console.log(`[backfill] ${apply ? "APPLY" : "preview"} on ${describeTarget(databaseUrl)}`);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    printPreview(await previewRewardBackfill(prisma));
    if (!apply) {
      console.log("Preview only. Re-run with --apply to write.");
      return;
    }

    const result = await applyRewardBackfill(prisma);
    console.log(`[backfill] Updated ${result.updated} goal(s):`, result.byRank);
    printPreview(await previewRewardBackfill(prisma));
  }
  finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("[backfill] Failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
