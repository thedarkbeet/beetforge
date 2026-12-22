import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcrypt";

import { XP_BY_RANK } from "../src/entities/progression/rules";
import { PrismaClient, Rank } from "../src/generated/prisma/client";

async function main() {
  /* eslint-disable node/no-process-env */
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  const seedEmail = process.env.SEED_EMAIL;
  const seedPassword = process.env.SEED_PASSWORD;
  /* eslint-enable node/no-process-env */

  if (!seedEmail || !seedPassword) {
    throw new Error("SEED_EMAIL and SEED_PASSWORD must be set in .env");
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  try {
    const email = seedEmail.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(seedPassword, 10);

    // Upsert the seed user
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash },
      create: { email, passwordHash },
    });

    // eslint-disable-next-line no-console
    console.log(`✓ User upserted: ${user.email} (id: ${user.id})`);

    // Clear existing data for idempotency (goals first due to FK)
    await prisma.goal.deleteMany({ where: { userId: user.id } });
    await prisma.skill.deleteMany({ where: { userId: user.id } });

    // eslint-disable-next-line no-console
    console.log(`✓ Cleared existing skills and goals for user`);

    // Create skills with nested goals
    const skillsData = [
      {
        skillName: "TypeScript",
        description: "Modern typed JavaScript development",
        rank: Rank.A,
        goals: [
          { goalName: "Master generics and utility types", done: true },
          { goalName: "Learn advanced type inference patterns" },
          { goalName: "Type a REST client end to end", done: true },
          { goalName: "Write a type-level parser", done: true },
          { goalName: "Migrate a project to strict mode", done: true },
        ],
      },
      {
        skillName: "React",
        description: "Building user interfaces with React",
        rank: Rank.B,
        goals: [
          { goalName: "Build a custom hooks library" },
        ],
      },
      {
        skillName: "Node.js",
        description: "Server-side JavaScript runtime",
        rank: Rank.B,
        goals: [
          { goalName: "Implement REST API best practices", done: true },
          { goalName: "Learn streaming and buffers" },
        ],
      },
      {
        skillName: "PostgreSQL",
        description: "Relational database management",
        rank: Rank.C,
        goals: [
          { goalName: "Optimize complex queries with indexes" },
        ],
      },
      {
        skillName: "Docker",
        description: "Containerization and deployment",
        rank: Rank.C,
        goals: [], // No goals yet
      },
      {
        skillName: "System Design",
        description: "Designing scalable distributed systems",
        rank: Rank.S,
        goals: [
          { goalName: "Study microservices architecture patterns" },
        ],
      },
    ];

    let totalSkills = 0;
    let totalGoals = 0;

    for (const skillData of skillsData) {
      const { goals, ...skillFields } = skillData;

      await prisma.skill.create({
        data: {
          ...skillFields,
          userId: user.id,
          goals: {
            // Completed goals carry the reward frozen at the skill's rank, so
            // the dashboard derives consistent progress from them.
            create: goals.map((g: { goalName: string; done?: boolean }) => ({
              goalName: g.goalName,
              userId: user.id,
              ...(g.done
                ? { isCompleted: true, completedAt: new Date(), rewardRank: skillFields.rank, rewardXp: XP_BY_RANK[skillFields.rank] }
                : { isCompleted: false }),
            })),
          },
        },
      });

      totalSkills++;
      totalGoals += goals.length;
    }

    // eslint-disable-next-line no-console
    console.log(`✓ Created ${totalSkills} skills and ${totalGoals} goals`);
    // eslint-disable-next-line no-console
    console.log("Seed completed successfully!");
  }
  finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
