import { ChevronDown, Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";

import type { NewSkill, SaveResult, Skill } from "@/src/entities/rank/types";

import { cn } from "@/src/lib/utils";

import AddSkillModal from "../add-skill-modal/add-skill-modal";
import ProgressBar from "../progress-bar/progress-bar";
import RankBadge from "../rank-badge/rank-badge";
import { Button } from "../ui/button";

type Restore = (skillId: string) => Promise<SaveResult>;

/** One archived skill: read-only summary and a restore button. */
function ArchivedSkill({ skill, onRestore }: { skill: Skill; onRestore: Restore }) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    setIsBusy(true);
    setError(null);
    const result = await onRestore(skill.id);
    // A successful restore unmounts this row.
    if (!result.ok) {
      setIsBusy(false);
      setError(result.error);
    }
  };

  return (
    <li className="grid gap-2 py-2">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 px-2 text-sm">
        <RankBadge rank={skill.rank} />
        <span className="min-w-0">
          <span className="block truncate text-muted-foreground">{skill.skillName}</span>
          <span className="block text-[11px] leading-4 text-muted-foreground">
            {`Lv ${skill.progress.level} · ${skill.progress.totalSkillXp} XP · ${skill.progress.creditedGoals} completed`}
          </span>
        </span>
        <Button variant="outline" size="sm" onClick={restore} disabled={isBusy} aria-label={`Restore skill ${skill.skillName}`}>
          {isBusy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
          Restore
        </Button>
      </div>
      {error && (
        <p role="alert" className="mx-2 border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  );
}

function ArchivedSkills({ skills, onRestore }: { skills: Skill[]; onRestore: Restore }) {
  const [expanded, setExpanded] = useState(false);
  if (skills.length === 0)
    return null;

  return (
    <div className="border-t-2 border-dashed border-border pt-2">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="archived-skills"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between gap-2 p-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {`Archived skills (${skills.length})`}
        <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <ul id="archived-skills" className="divide-y-2 divide-dashed divide-border">
          {skills.map(skill => <ArchivedSkill key={skill.id} skill={skill} onRestore={onRestore} />)}
        </ul>
      )}
    </div>
  );
}

type SkillsTableProps = {
  skills: Skill[];
  archivedSkills: Skill[];
  selectedSkillId: string | null;
  setSelectedSkillId: (id: string | null) => void;
  onAddSkill: (skill: NewSkill) => Promise<SaveResult>;
  onRestoreSkill: Restore;
};

function SkillsTable({ skills, archivedSkills, selectedSkillId, setSelectedSkillId, onAddSkill, onRestoreSkill }: SkillsTableProps) {
  return (
    <section aria-labelledby="skills-heading" className="flex min-w-0 flex-col gap-3 border-2 border-input bg-card p-3 shadow-panel sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-input pb-3">
        <h2 id="skills-heading" className="font-pixel text-lg leading-6 font-semibold">Skills</h2>
        <AddSkillModal onAddSkill={onAddSkill} />
      </div>
      {skills.length === 0
        ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {archivedSkills.length > 0
                ? "No active skills. Restore one below or add a new skill."
                : "No skills yet. Use Add Skill to create your first one."}
            </p>
          )
        : (
            <ul className="divide-y-2 divide-dashed divide-border">
              {skills.map((skill) => {
                const isSelected = selectedSkillId === skill.id;
                const { level, goalsInLevel, goalsPerLevel, totalSkillXp } = skill.progress;
                return (
                  <li key={skill.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedSkillId(isSelected ? null : skill.id)}
                      className={cn(
                        "grid w-full grid-cols-[2rem_minmax(0,1fr)_6.5rem] items-center gap-3 p-2 text-left text-sm transition-colors hover:bg-selection focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                        isSelected && "bg-selection shadow-[inset_4px_0_0_0_var(--primary)]",
                      )}
                    >
                      <RankBadge rank={skill.rank} />
                      <span className="truncate">{skill.skillName}</span>
                      <span className="grid gap-1">
                        <span className="flex justify-between gap-2 text-[11px] leading-4 text-muted-foreground">
                          <span>
                            Lv
                            {" "}
                            <strong className="font-mono font-medium text-foreground">{level}</strong>
                          </span>
                          <span className="font-mono tabular-nums">{`${totalSkillXp} XP`}</span>
                        </span>
                        <ProgressBar
                          variant="thin"
                          tone="level"
                          value={(goalsInLevel / goalsPerLevel) * 100}
                          label={`${skill.skillName} level progress`}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      <ArchivedSkills skills={archivedSkills} onRestore={onRestoreSkill} />
    </section>
  );
}

export default SkillsTable;
