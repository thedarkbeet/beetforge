import { Loader2, Pencil, Trash } from "lucide-react";

import type { Skill } from "@/src/entities/rank/types";

import { Checkbox } from "@/src/components/ui/checkbox";
import { cn } from "@/src/lib/utils";

import ProgressBar from "../progress-bar/progress-bar";
import RankBadge from "../rank-badge/rank-badge";

const panelClass = "flex min-w-0 flex-col gap-3.5 border-2 border-input bg-card p-3 shadow-panel sm:p-4";

function TasksTable({ selectedSkill, onToggleGoal, loadingGoalIds }: { selectedSkill: Skill | null; onToggleGoal: (goalId: string) => void; loadingGoalIds: Set<string> }) {
  if (!selectedSkill) {
    return (
      <section aria-labelledby="goals-heading" className={panelClass}>
        <div className="border-b-2 border-input pb-3">
          <h2 id="goals-heading" className="font-pixel text-lg leading-6 font-semibold">Goals</h2>
        </div>
        <p className="py-6 text-center text-sm text-muted-foreground">
          Select a skill to view its goals
        </p>
      </section>
    );
  }

  // Level progress is goals toward the next level; XP is shown separately
  // because a rank change makes a single XP denominator misleading.
  const { level, goalsInLevel, goalsPerLevel, totalSkillXp } = selectedSkill.progress;
  const levelProgress = (goalsInLevel / goalsPerLevel) * 100;

  return (
    <section aria-labelledby="goals-heading" className={panelClass}>
      <div className="flex items-center justify-between gap-2 border-b-2 border-input pb-3">
        <div className="min-w-0">
          <span className="block text-xs text-muted-foreground">Goals</span>
          <h2 id="goals-heading" className="truncate font-pixel text-lg leading-6 font-semibold">{selectedSkill.skillName}</h2>
        </div>
        <RankBadge rank={selectedSkill.rank} size="pill" />
      </div>
      <p className="text-sm wrap-break-word text-muted-foreground">
        <span className="font-medium text-foreground">Goal: </span>
        {selectedSkill.description ?? "No description"}
      </p>
      <div className="grid gap-1.5">
        <div className="flex justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Lvl
            {" "}
            <strong className="font-mono font-medium text-foreground">{level}</strong>
            {` · ${goalsInLevel}/${goalsPerLevel} goals`}
          </span>
          <span className="font-mono tabular-nums">{`${totalSkillXp} XP`}</span>
        </div>
        <ProgressBar tone="level" value={levelProgress} label={`${selectedSkill.skillName} level progress`} />
      </div>
      <div className="border-2 border-input bg-background px-3">
        {selectedSkill.goals.length === 0
          ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                No goals yet
              </p>
            )
          : (
              <ul className="divide-y-2 divide-dashed divide-border">
                {selectedSkill.goals.map((goal) => {
                  const isLoading = loadingGoalIds.has(goal.id);
                  return (
                    <li key={goal.id} className="flex items-start gap-2.5 py-2.5 text-sm">
                      <div className="mt-px grid size-[18px] shrink-0 place-items-center">
                        {isLoading
                          ? <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" aria-label="Saving" />
                          : <Checkbox checked={goal.isCompleted} onCheckedChange={() => onToggleGoal(goal.id)} aria-label={goal.goalName} />}
                      </div>
                      <span className={cn("min-w-0 flex-1 wrap-break-word", goal.isCompleted && "text-muted-foreground line-through")}>{goal.goalName}</span>
                      <div aria-hidden="true" className="flex shrink-0 gap-2 text-muted-foreground">
                        <Pencil className="size-4" />
                        <Trash className="size-4" />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
      </div>
    </section>
  );
}

export default TasksTable;
