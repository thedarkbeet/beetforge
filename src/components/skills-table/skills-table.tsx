import type { NewSkill, SaveResult, Skill } from "@/src/entities/rank/types";

import { cn } from "@/src/lib/utils";

import AddSkillModal from "../add-skill-modal/add-skill-modal";
import ProgressBar from "../progress-bar/progress-bar";
import RankBadge from "../rank-badge/rank-badge";

function SkillsTable({ skills, selectedSkillId, setSelectedSkillId, onAddSkill }: { skills: Skill[]; selectedSkillId: string | null; setSelectedSkillId: (id: string | null) => void; onAddSkill: (skill: NewSkill) => Promise<SaveResult> }) {
  return (
    <section aria-labelledby="skills-heading" className="flex min-w-0 flex-col gap-3 border-2 border-input bg-card p-3 shadow-panel sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-input pb-3">
        <h2 id="skills-heading" className="font-pixel text-lg leading-6 font-semibold">Skills</h2>
        <AddSkillModal onAddSkill={onAddSkill} />
      </div>
      {skills.length === 0
        ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No skills yet</p>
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
    </section>
  );
}

export default SkillsTable;
