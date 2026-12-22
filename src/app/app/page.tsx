"use client";
import { useEffect, useState } from "react";

import type { NewSkill, Skill } from "@/src/entities/rank/types";

import Character from "@/src/components/character/character";
import Header from "@/src/components/header/header";
import ProgressBar from "@/src/components/progress-bar/progress-bar";
import SkillsTable from "@/src/components/skills-table/skills-table";
import TasksTable from "@/src/components/tasks-table/tasks-table";
import { cn } from "@/src/lib/utils";

type ActivePanel = "skills" | "goals";

export default function HomePage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const selectedSkill = skills.find(skill => skill.id === selectedSkillId) ?? null;

  const [loadingGoalIds, setLoadingGoalIds] = useState<Set<string>>(new Set());

  // Mobile tabs state
  const [activePanel, setActivePanel] = useState<ActivePanel>("skills");

  // Handle skill selection with auto-switch to Goals on mobile
  const handleSelectSkill = (skillId: string | null) => {
    if (skillId === selectedSkillId) {
      // Deselecting
      setSelectedSkillId(null);
    }
    else {
      setSelectedSkillId(skillId);
      // Auto-switch to Goals panel when selecting a skill (for mobile UX)
      if (skillId !== null) {
        setActivePanel("goals");
      }
    }
  };

  const fetchSkills = async (): Promise<Skill[]> => {
    const res = await fetch("/api/skills");
    if (!res.ok) {
      throw new Error("Failed to fetch skills");
    }
    const data = await res.json();
    return data.skills;
  };

  // Load skills on mount
  useEffect(() => {
    fetchSkills()
      .then(setSkills)
      .catch(err => setError(err instanceof Error ? err.message : "Unknown error"))
      .finally(() => setIsLoading(false));
  }, []);

  const addSkill = async (newSkill: NewSkill) => {
    try {
      // 1. Create the skill
      const skillRes = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillName: newSkill.skillName,
          description: newSkill.description,
          rank: newSkill.rank,
        }),
      });

      if (!skillRes.ok) {
        throw new Error("Failed to create skill");
      }

      const { skill: createdSkill } = await skillRes.json();
      const skillId = createdSkill.id;

      // 2. Create goals for the skill
      const createdGoals = [];
      for (const goal of newSkill.goals) {
        const goalRes = await fetch(`/api/skills/${skillId}/goals`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ goalName: goal.goalName }),
        });

        if (!goalRes.ok) {
          console.error("Failed to create goal:", goal.goalName);
          continue;
        }

        // New goals always start open; completion is a separate action.
        const { goal: createdGoal } = await goalRes.json();
        createdGoals.push(createdGoal);
      }

      // 3. Add the complete skill with goals to state
      const fullSkill: Skill = {
        id: createdSkill.id,
        skillName: createdSkill.skillName,
        description: createdSkill.description,
        rank: createdSkill.rank,
        progress: createdSkill.progress,
        goals: createdGoals.map(g => ({
          id: g.id,
          goalName: g.goalName,
          isCompleted: g.isCompleted,
        })),
      };

      setSkills(prev => [...prev, fullSkill]);
    }
    catch (err) {
      console.error("Error adding skill:", err);
    }
  };

  const toggleGoal = async (goalId: string) => {
    const current = skills.flatMap(skill => skill.goals).find(goal => goal.id === goalId);
    if (!current || loadingGoalIds.has(goalId)) {
      return;
    }
    setLoadingGoalIds(prev => new Set(prev).add(goalId));

    try {
      // Send the desired state, so a retry cannot undo the first request.
      const res = await fetch(`/api/goals/${goalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: !current.isCompleted }),
      });

      if (!res.ok) {
        throw new Error("Failed to update goal");
      }

      const { goal: savedGoal, progress } = await res.json();

      // Render the committed goal and the server's progress for its skill.
      setSkills(prev =>
        prev.map(skill => skill.id !== savedGoal.skillId
          ? skill
          : {
              ...skill,
              progress,
              goals: skill.goals.map(goal =>
                goal.id === goalId ? { ...goal, isCompleted: savedGoal.isCompleted } : goal,
              ),
            }),
      );
    }
    catch (err) {
      console.error("Error updating goal:", err);
      // The outcome is uncertain: reconcile with the server before the next action.
      await fetchSkills().then(setSkills).catch(() => {});
    }
    finally {
      setLoadingGoalIds((prev) => {
        const next = new Set(prev);
        next.delete(goalId);
        return next;
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="grid justify-items-center gap-3 border-2 border-input bg-card px-10 py-8 shadow-panel">
          <ProgressBar value={40} label="Loading" className="w-40" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <p role="alert" className="border-2 border-destructive bg-card px-8 py-10 text-sm text-destructive shadow-panel">
          Error:
          {" "}
          {error}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh p-3 sm:p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 sm:gap-6">
        <Header />
        <main className="flex flex-col gap-3 sm:gap-6">
          <h1 className="sr-only">Dashboard</h1>
          <Character />

          {/* Mobile tabs - only visible on small screens */}
          <div className="grid grid-cols-2 gap-2 lg:hidden">
            <button
              type="button"
              aria-pressed={activePanel === "skills"}
              onClick={() => setActivePanel("skills")}
              className={cn(
                "h-9 border-2 font-pixel text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                activePanel === "skills"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-muted hover:bg-accent",
              )}
            >
              Skills
            </button>
            <button
              type="button"
              aria-pressed={activePanel === "goals"}
              onClick={() => setActivePanel("goals")}
              className={cn(
                "h-9 border-2 font-pixel text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                activePanel === "goals"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-muted hover:bg-accent",
              )}
            >
              Goals
            </button>
          </div>

          {/* Content grid - stacked on mobile (with tabs), side-by-side on lg+ */}
          <div className="grid grid-cols-1 items-start gap-3 sm:gap-6 lg:grid-cols-2">
            {/* Skills panel */}
            <div className={cn(
              "min-w-0",
              activePanel !== "skills" && "hidden lg:block",
            )}
            >
              <SkillsTable
                skills={skills}
                selectedSkillId={selectedSkillId}
                setSelectedSkillId={handleSelectSkill}
                onAddSkill={addSkill}
              />
            </div>

            {/* Goals panel */}
            <div className={cn(
              "min-w-0",
              activePanel !== "goals" && "hidden lg:block",
            )}
            >
              <TasksTable
                selectedSkill={selectedSkill}
                onToggleGoal={toggleGoal}
                loadingGoalIds={loadingGoalIds}
              />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
