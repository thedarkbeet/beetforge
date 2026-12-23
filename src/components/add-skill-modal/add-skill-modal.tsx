"use client";

import { Loader2, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { NewSkill, Rank, SaveResult } from "@/src/entities/rank/types";

import { DESCRIPTION_MAX, DRAFT_GOALS_MAX, GOAL_NAME_MAX, SKILL_NAME_MAX } from "@/src/entities/skill/limits";

import SelectRank, { RankHint } from "../select-rank/select-rank";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

type DraftGoal = { id: number; value: string };

/** Which input the error points at: a skill field or one draft goal row. */
type InvalidTarget = "skillName" | "rank" | "description" | { goalId: number };

const ERROR_ID = "add-skill-error";

function targetElementId(target: InvalidTarget): string {
  if (typeof target === "object")
    return `goal-${target.goalId}`;
  return { skillName: "skill-name", rank: "skill-rank", description: "skill-desc" }[target];
}

/** Maps an API `field` such as `goals[1].goalName` back to the draft input that produced it. */
function targetFromField(field: string | undefined, submittedGoalIds: number[]): InvalidTarget | null {
  if (field === "skillName" || field === "rank" || field === "description")
    return field;
  const index = field?.match(/^goals\[(\d+)\]/)?.[1];
  const goalId = index === undefined ? submittedGoalIds[0] : submittedGoalIds[Number(index)];
  return field?.startsWith("goals") && goalId !== undefined ? { goalId } : null;
}

function AddSkillModal({ onAddSkill }: { onAddSkill: (skill: NewSkill) => Promise<SaveResult> }) {
  const [open, setOpen] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [description, setDescription] = useState("");
  const [rank, setRank] = useState<Rank | undefined>(undefined);
  const nextGoalId = useRef(1);
  const [goals, setGoals] = useState<DraftGoal[]>([{ id: 0, value: "" }]);

  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<InvalidTarget | null>(null);

  // Move focus to the input the error points at.
  useEffect(() => {
    if (invalid)
      document.getElementById(targetElementId(invalid))?.focus();
  }, [invalid]);

  const isInvalid = (target: InvalidTarget) =>
    invalid !== null && targetElementId(invalid) === targetElementId(target);

  const invalidProps = (target: InvalidTarget) =>
    isInvalid(target) ? { "aria-invalid": true, "aria-describedby": ERROR_ID } : {};

  // Editing the highlighted input clears its error; the rest of the draft stays.
  const clearError = (target: InvalidTarget) => {
    if (isInvalid(target)) {
      setInvalid(null);
      setFormError(null);
    }
  };

  const addGoal = () => {
    setGoals(prev => [...prev, { id: nextGoalId.current++, value: "" }]);
  };

  const removeGoal = (id: number) => {
    clearError({ goalId: id });
    setGoals(prev => prev.filter(goal => goal.id !== id));
  };

  const updateGoal = (id: number, value: string) => {
    clearError({ goalId: id });
    setGoals(prev => prev.map(goal => (goal.id === id ? { ...goal, value } : goal)));
  };

  const fail = (error: string, target: InvalidTarget | null) => {
    setFormError(error);
    setInvalid(target);
  };

  const resetDraft = () => {
    setSkillName("");
    setDescription("");
    setRank(undefined);
    setGoals([{ id: 0, value: "" }]);
    nextGoalId.current = 1;
    setFormError(null);
    setInvalid(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSaving)
      return;

    if (!skillName.trim())
      return fail("Enter a skill name", "skillName");
    if (!rank)
      return fail("Choose a rank", "rank");
    if (!description.trim())
      return fail("Enter a description", "description");

    const filled = goals.filter(goal => goal.value.trim() !== "");
    if (filled.length === 0)
      return fail("Add at least one goal", { goalId: goals[0].id });

    setIsSaving(true);
    setFormError(null);
    setInvalid(null);
    const result = await onAddSkill({
      skillName: skillName.trim(),
      description: description.trim(),
      rank,
      goals: filled.map(goal => ({ goalName: goal.value.trim() })),
    });
    setIsSaving(false);

    if (!result.ok) {
      // Keep the dialog and the whole draft; point at the rejected input.
      return fail(result.error, targetFromField(result.field, filled.map(goal => goal.id)));
    }

    resetDraft();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={next => !isSaving && setOpen(next)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus />
          Add Skill
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[460px]">
        <form onSubmit={handleSubmit} className="grid gap-5" aria-busy={isSaving}>
          <DialogHeader>
            <DialogTitle>Add Skill</DialogTitle>
            <DialogDescription>
              Add a new skill to your list. Click save when you&apos;re
              done.
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={isSaving} className="grid gap-4">
            <div className="grid gap-3">
              <Label htmlFor="skill-name">Skill Name</Label>
              <Input
                id="skill-name"
                name="name"
                placeholder="Snowboarding"
                maxLength={SKILL_NAME_MAX}
                required
                value={skillName}
                onChange={(e) => {
                  clearError("skillName");
                  setSkillName(e.target.value);
                }}
                {...invalidProps("skillName")}
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="skill-rank">Rank</Label>
              <SelectRank
                id="skill-rank"
                describedBy="skill-rank-hint"
                value={rank}
                invalid={isInvalid("rank")}
                disabled={isSaving}
                onValueChange={(value) => {
                  clearError("rank");
                  setRank(value);
                }}
              />
              <RankHint id="skill-rank-hint" />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="skill-desc">Description</Label>
              <Textarea
                id="skill-desc"
                name="desc"
                placeholder="Enter skill description"
                rows={4}
                maxLength={DESCRIPTION_MAX}
                required
                value={description}
                onChange={(e) => {
                  clearError("description");
                  setDescription(e.target.value);
                }}
                {...invalidProps("description")}
              />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor={`goal-${goals[0]?.id}`}>Goals</Label>
                <Button type="button" variant="outline" size="icon-sm" aria-label="Add goal" onClick={addGoal} disabled={goals.length >= DRAFT_GOALS_MAX}>
                  <Plus />
                </Button>
              </div>
              {goals.map((goal, index) => (
                <div key={goal.id} className="grid grid-cols-[1fr_auto] items-center gap-2">
                  <Input
                    id={`goal-${goal.id}`}
                    name={`goal-${goal.id}`}
                    aria-label={`Goal ${index + 1}`}
                    placeholder={index === 0 ? "Add at least one goal" : "Add your goal"}
                    maxLength={GOAL_NAME_MAX}
                    value={goal.value}
                    onChange={e => updateGoal(goal.id, e.target.value)}
                    required={index === 0}
                    {...invalidProps({ goalId: goal.id })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove goal ${index + 1}`}
                    onClick={() => removeGoal(goal.id)}
                    disabled={goals.length === 1}
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>
          </fieldset>
          {formError && (
            <p id={ERROR_ID} role="alert" className="border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}
          <DialogFooter className="gap-3 border-t-2 border-dashed border-border pt-4">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isSaving}>Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {isSaving ? "Saving..." : "Save Skill"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default AddSkillModal;
