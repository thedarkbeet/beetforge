import { Loader2, Pencil, Plus, Trash } from "lucide-react";
import { useState } from "react";

import type { SaveResult, Skill } from "@/src/entities/rank/types";

import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Input } from "@/src/components/ui/input";
import { cn } from "@/src/lib/utils";

import ProgressBar from "../progress-bar/progress-bar";
import RankBadge from "../rank-badge/rank-badge";

const panelClass = "flex min-w-0 flex-col gap-3.5 border-2 border-input bg-card p-3 shadow-panel sm:p-4";

type AddGoal = (skillId: string, goalName: string) => Promise<SaveResult>;

/** Adds one goal to an existing skill. The typed name stays until the save is confirmed. */
function AddGoalForm({ skill, onAddGoal }: { skill: Skill; onAddGoal: AddGoal }) {
  const [goalName, setGoalName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = `add-goal-error-${skill.id}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving)
      return;
    const name = goalName.trim();
    if (!name) {
      setError("Enter a goal name");
      return;
    }

    setIsSaving(true);
    setError(null);
    const result = await onAddGoal(skill.id, name);
    setIsSaving(false);

    if (result.ok)
      setGoalName("");
    else
      setError(result.error);
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-2" aria-busy={isSaving}>
      <div className="grid grid-cols-[1fr_auto] items-center gap-2">
        <Input
          aria-label={`New goal for ${skill.skillName}`}
          placeholder="Add a goal"
          maxLength={40}
          value={goalName}
          disabled={isSaving}
          onChange={(e) => {
            setError(null);
            setGoalName(e.target.value);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <Button type="submit" variant="outline" disabled={isSaving}>
          {isSaving
            ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            : <Plus aria-hidden="true" />}
          {isSaving ? "Saving..." : "Add"}
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

function TasksTable({ selectedSkill, onToggleGoal, onAddGoal, loadingGoalIds }: { selectedSkill: Skill | null; onToggleGoal: (goalId: string) => void; onAddGoal: AddGoal; loadingGoalIds: Set<string> }) {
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
      <AddGoalForm key={selectedSkill.id} skill={selectedSkill} onAddGoal={onAddGoal} />
    </section>
  );
}

export default TasksTable;
