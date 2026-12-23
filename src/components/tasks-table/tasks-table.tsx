import { Archive, Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";

import type { Goal, SaveResult, Skill, SkillEdit } from "@/src/entities/rank/types";

import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Input } from "@/src/components/ui/input";
import { GOAL_NAME_MAX } from "@/src/entities/skill/limits";
import { cn } from "@/src/lib/utils";

import ConfirmDialog from "../confirm-dialog/confirm-dialog";
import EditSkillDialog from "../edit-skill-dialog/edit-skill-dialog";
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
          maxLength={GOAL_NAME_MAX}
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

export type GoalActions = {
  toggleGoal: (goalId: string) => void;
  addGoal: AddGoal;
  renameGoal: (goalId: string, goalName: string) => Promise<SaveResult>;
  editSkill: (skillId: string, edit: SkillEdit) => Promise<SaveResult>;
  archiveGoal: (goalId: string) => Promise<SaveResult>;
  setSkillArchived: (skillId: string, archived: boolean) => Promise<SaveResult>;
};

/** One goal row. The pencil opens an inline rename; Escape cancels it. */
function GoalItem({ goal, isLoading, actions }: { goal: Goal; isLoading: boolean; actions: GoalActions }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = `rename-goal-error-${goal.id}`;

  const cancel = () => {
    setDraft(null);
    setError(null);
  };

  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draft === null || isSaving)
      return;
    const name = draft.trim();
    if (!name) {
      setError("Enter a goal name");
      return;
    }
    if (name === goal.goalName) {
      cancel();
      return;
    }
    setIsSaving(true);
    const result = await actions.renameGoal(goal.id, name);
    setIsSaving(false);
    if (result.ok)
      cancel();
    else
      setError(result.error);
  };

  if (draft !== null) {
    return (
      <li className="py-2.5">
        <form onSubmit={handleRename} className="grid gap-2" aria-busy={isSaving}>
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-1.5">
            <Input
              autoFocus
              aria-label={`New name for ${goal.goalName}`}
              maxLength={GOAL_NAME_MAX}
              value={draft}
              disabled={isSaving}
              onChange={(e) => {
                setError(null);
                setDraft(e.target.value);
              }}
              onKeyDown={e => e.key === "Escape" && (e.preventDefault(), cancel())}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
            <Button type="submit" variant="outline" size="icon" aria-label="Save goal name" disabled={isSaving}>
              {isSaving ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Check />}
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Cancel rename" disabled={isSaving} onClick={cancel}>
              <X />
            </Button>
          </div>
          {error && (
            <p id={errorId} role="alert" className="border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-2.5 py-2.5 text-sm">
      <div className="mt-px grid size-[18px] shrink-0 place-items-center">
        {isLoading
          ? <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" aria-label="Saving" />
          : <Checkbox checked={goal.isCompleted} onCheckedChange={() => actions.toggleGoal(goal.id)} aria-label={goal.goalName} />}
      </div>
      <span className={cn("min-w-0 flex-1 wrap-break-word", goal.isCompleted && "text-muted-foreground line-through")}>{goal.goalName}</span>
      <div className="-my-1.5 flex shrink-0 gap-1">
        <Button variant="ghost" size="icon-sm" aria-label={`Rename goal ${goal.goalName}`} onClick={() => setDraft(goal.goalName)}>
          <Pencil />
        </Button>
        <ConfirmDialog
          trigger={(
            <Button variant="ghost" size="icon-sm" aria-label={`Archive goal ${goal.goalName}`}>
              <Archive />
            </Button>
          )}
          title="Archive goal?"
          description={goal.isCompleted
            ? (
                <>
                  <span>{`“${goal.goalName}” leaves your goal list, but it stays completed: the skill keeps its XP and level.`}</span>
                  <span>If you checked it off by mistake, cancel and uncheck it first.</span>
                </>
              )
            : <span>{`“${goal.goalName}” leaves your goal list. It earned no XP, so the skill's progress doesn't change.`}</span>}
          confirmLabel="Archive Goal"
          onConfirm={() => actions.archiveGoal(goal.id)}
        />
      </div>
    </li>
  );
}

function TasksTable({ selectedSkill, actions, loadingGoalIds }: { selectedSkill: Skill | null; actions: GoalActions; loadingGoalIds: Set<string> }) {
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
  const goalsToNext = goalsPerLevel - goalsInLevel;

  return (
    <section aria-labelledby="goals-heading" className={panelClass}>
      <div className="flex items-center justify-between gap-2 border-b-2 border-input pb-3">
        <div className="min-w-0">
          <span className="block text-xs text-muted-foreground">Goals</span>
          <h2 id="goals-heading" className="truncate font-pixel text-lg leading-6 font-semibold">{selectedSkill.skillName}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <EditSkillDialog key={selectedSkill.id} skill={selectedSkill} onEditSkill={actions.editSkill} />
          <ConfirmDialog
            trigger={(
              <Button variant="ghost" size="icon-sm" aria-label={`Archive skill ${selectedSkill.skillName}`}>
                <Archive />
              </Button>
            )}
            title="Archive skill?"
            description={(
              <>
                <span>{`${selectedSkill.skillName} and its goals leave your dashboard. Its level, ${totalSkillXp} XP and completed goals are kept and still count in your summary.`}</span>
                <span>While archived it can't be changed. Restore it any time from Archived skills; goals you archived one by one stay archived.</span>
              </>
            )}
            confirmLabel="Archive Skill"
            onConfirm={() => actions.setSkillArchived(selectedSkill.id, true)}
          />
          <RankBadge rank={selectedSkill.rank} size="pill" />
        </div>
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
        <p className="text-xs text-muted-foreground">
          {`${goalsToNext} more ${goalsToNext === 1 ? "goal" : "goals"} to reach Lvl ${level + 1}. XP depends on rank; levels don't.`}
        </p>
      </div>
      <div className="border-2 border-input bg-background px-3">
        {selectedSkill.goals.length === 0
          ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                No goals yet. Add the first one below.
              </p>
            )
          : (
              <ul className="divide-y-2 divide-dashed divide-border">
                {selectedSkill.goals.map(goal => (
                  <GoalItem key={goal.id} goal={goal} isLoading={loadingGoalIds.has(goal.id)} actions={actions} />
                ))}
              </ul>
            )}
      </div>
      <AddGoalForm key={selectedSkill.id} skill={selectedSkill} onAddGoal={actions.addGoal} />
    </section>
  );
}

export default TasksTable;
