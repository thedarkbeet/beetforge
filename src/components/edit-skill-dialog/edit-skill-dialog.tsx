"use client";

import { Loader2, Pencil } from "lucide-react";
import { useEffect, useState } from "react";

import type { Rank, SaveResult, Skill, SkillEdit } from "@/src/entities/rank/types";

import { XP_BY_RANK } from "@/src/entities/progression/rules";
import { DESCRIPTION_MAX, SKILL_NAME_MAX } from "@/src/entities/skill/limits";

import SelectRank, { RankHint } from "../select-rank/select-rank";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

type Field = "skillName" | "rank" | "description";

const ERROR_ID = "edit-skill-error";
const FIELD_IDS: Record<Field, string> = { skillName: "edit-skill-name", rank: "edit-skill-rank", description: "edit-skill-desc" };

/** Edits a skill's name, rank and description (BF-09). Sends only the changed fields. */
function EditSkillDialog({ skill, onEditSkill }: { skill: Skill; onEditSkill: (skillId: string, edit: SkillEdit) => Promise<SaveResult> }) {
  const [open, setOpen] = useState(false);
  const [skillName, setSkillName] = useState(skill.skillName);
  const [rank, setRank] = useState<Rank>(skill.rank);
  const [description, setDescription] = useState(skill.description ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Field | null>(null);

  useEffect(() => {
    if (invalid)
      document.getElementById(FIELD_IDS[invalid])?.focus();
  }, [invalid]);

  // Start every opening from the saved values.
  const handleOpenChange = (next: boolean) => {
    if (isSaving)
      return;
    if (next) {
      setSkillName(skill.skillName);
      setRank(skill.rank);
      setDescription(skill.description ?? "");
      setFormError(null);
      setInvalid(null);
    }
    setOpen(next);
  };

  const invalidProps = (field: Field) =>
    invalid === field ? { "aria-invalid": true, "aria-describedby": ERROR_ID } : {};

  const clearError = (field: Field) => {
    if (invalid === field) {
      setInvalid(null);
      setFormError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSaving)
      return;

    const name = skillName.trim();
    if (!name) {
      setFormError("Enter a skill name");
      setInvalid("skillName");
      return;
    }

    const edit: SkillEdit = {};
    if (name !== skill.skillName)
      edit.skillName = name;
    if (rank !== skill.rank)
      edit.rank = rank;
    if ((description.trim() || null) !== skill.description)
      edit.description = description.trim() || null;
    if (Object.keys(edit).length === 0) {
      setOpen(false);
      return;
    }

    setIsSaving(true);
    setFormError(null);
    setInvalid(null);
    const result = await onEditSkill(skill.id, edit);
    setIsSaving(false);

    if (!result.ok) {
      setFormError(result.error);
      const field = result.field as Field | undefined;
      setInvalid(field && field in FIELD_IDS ? field : null);
      return;
    }
    setOpen(false);
  };

  const rankChanged = rank !== skill.rank;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit skill ${skill.skillName}`}>
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[460px]">
        <form onSubmit={handleSubmit} className="grid gap-5" aria-busy={isSaving}>
          <DialogHeader>
            <DialogTitle>Edit Skill</DialogTitle>
            <DialogDescription>
              Rename the skill, change its rank or update its description.
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={isSaving} className="grid gap-4">
            <div className="grid gap-3">
              <Label htmlFor={FIELD_IDS.skillName}>Skill Name</Label>
              <Input
                id={FIELD_IDS.skillName}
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
              <Label htmlFor={FIELD_IDS.rank}>Rank</Label>
              <SelectRank
                id={FIELD_IDS.rank}
                describedBy="edit-skill-rank-hint"
                value={rank}
                invalid={invalid === "rank"}
                disabled={isSaving}
                onValueChange={(value) => {
                  clearError("rank");
                  setRank(value);
                }}
              />
              <RankHint id="edit-skill-rank-hint" />
              {rankChanged && (
                <p className="border-2 border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                  {`Goals you complete from now on earn ${XP_BY_RANK[rank]} XP. The ${skill.progress.totalSkillXp} XP already earned keeps its value, and level progress is unchanged.`}
                </p>
              )}
            </div>
            <div className="grid gap-3">
              <Label htmlFor={FIELD_IDS.description}>Description</Label>
              <Textarea
                id={FIELD_IDS.description}
                rows={4}
                maxLength={DESCRIPTION_MAX}
                placeholder="Optional"
                value={description}
                onChange={(e) => {
                  clearError("description");
                  setDescription(e.target.value);
                }}
                {...invalidProps("description")}
              />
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
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default EditSkillDialog;
