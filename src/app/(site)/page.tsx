import { Check } from "lucide-react";
import Link from "next/link";

import type { Rank } from "@/src/entities/rank/types";

import ProgressBar from "@/src/components/progress-bar/progress-bar";
import PublicHeader from "@/src/components/public-header/public-header";
import RankBadge from "@/src/components/rank-badge/rank-badge";
import { Button } from "@/src/components/ui/button";

// Illustrative rows for the hero preview; not user data.
const previewSkills: { rank: Rank; name: string; level: number; xp: number; progress: number }[] = [
  { rank: "S", name: "Japanese", level: 4, xp: 1500, progress: 75 },
  { rank: "B", name: "Snowboarding", level: 2, xp: 250, progress: 25 },
  { rank: "C", name: "Cooking", level: 3, xp: 225, progress: 25 },
];

const featureCard = "grid content-start gap-2.5 border-2 border-input bg-card p-5 shadow-panel";

export default function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 py-10 sm:gap-16 sm:px-8 sm:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="flex flex-col items-start gap-5 sm:gap-6">
            <span className="inline-flex items-center gap-2 border-2 border-input bg-muted px-2.5 py-1 text-xs text-foreground">
              <span aria-hidden="true" className="size-2 bg-level-fill" />
              In Development
            </span>

            <h1 className="font-pixel text-4xl leading-10 font-semibold md:text-5xl md:leading-[52px]">
              Level Up Your Skills
            </h1>

            <p className="max-w-xl text-base leading-6 text-muted-foreground">
              BeetForge is a gamified personal skills tracker.
              Set goals, complete tasks, earn experience, and rank up your abilities.
            </p>

            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/login">Sign In & Get Started</Link>
            </Button>
          </div>

          {/* Decorative preview of the dashboard */}
          <div aria-hidden="true" className="mx-auto grid w-full max-w-md gap-4 border-2 border-input bg-card p-5 shadow-panel sm:p-6">
            <div className="flex items-center gap-4">
              <div className="pixel-avatar size-[104px] shrink-0 border-2 border-input bg-muted [--px:8px]" />
              <div className="grid flex-1 gap-2">
                <span className="font-pixel text-xl leading-6 font-semibold">Level 10</span>
                <ProgressBar value={62} label="Character XP" />
              </div>
            </div>
            <ul className="divide-y-2 divide-dashed divide-border">
              {previewSkills.map(skill => (
                <li key={skill.name} className="grid grid-cols-[2rem_minmax(0,1fr)_6.5rem] items-center gap-3 p-2 text-sm">
                  <RankBadge rank={skill.rank} />
                  <span className="truncate">{skill.name}</span>
                  <span className="grid gap-1">
                    <span className="flex justify-between text-[11px] leading-4 text-muted-foreground">
                      <span>
                        Lv
                        {" "}
                        <strong className="font-mono font-medium text-foreground">{skill.level}</strong>
                      </span>
                      <span className="font-mono">{`${skill.xp} XP`}</span>
                    </span>
                    <ProgressBar variant="thin" tone="level" value={skill.progress} label={`${skill.name} level progress`} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Features preview */}
        <div className="grid gap-5 sm:grid-cols-3">
          <div className={featureCard}>
            <RankBadge rank="S" size="lg" />
            <h2 className="font-pixel text-lg leading-6 font-semibold">Rank System</h2>
            <p className="text-sm text-muted-foreground">
              From C to S — develop your skills and reach new levels
            </p>
          </div>

          <div className={featureCard}>
            <div className="flex h-11 items-center">
              <ProgressBar value={70} label="Experience example" className="w-30" />
            </div>
            <h2 className="font-pixel text-lg leading-6 font-semibold">Experience</h2>
            <p className="text-sm text-muted-foreground">
              Complete tasks, earn XP, and track your progress
            </p>
          </div>

          <div className={featureCard}>
            <span aria-hidden="true" className="grid size-11 place-items-center bg-primary text-primary-foreground">
              <Check className="size-6" strokeWidth={3} />
            </span>
            <h2 className="font-pixel text-lg leading-6 font-semibold">Goals & Tasks</h2>
            <p className="text-sm text-muted-foreground">
              Break down skills into goals and mark them complete
            </p>
          </div>
        </div>
      </main>

      <footer className="shrink-0 border-t-2 border-dashed border-border py-4">
        <div className="container mx-auto px-4 text-center text-xs text-muted-foreground">
          BeetForge © 2026
        </div>
      </footer>
    </div>
  );
}
