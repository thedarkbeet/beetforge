"use client";
import { RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Goal, NewSkill, SaveResult, Skill, SkillEdit } from "@/src/entities/rank/types";

import Character from "@/src/components/character/character";
import Header from "@/src/components/header/header";
import ProgressBar from "@/src/components/progress-bar/progress-bar";
import SiteFooter from "@/src/components/site-footer/site-footer";
import SkillsTable from "@/src/components/skills-table/skills-table";
import TasksTable from "@/src/components/tasks-table/tasks-table";
import { Button } from "@/src/components/ui/button";
import { summarizeCharacter } from "@/src/entities/character/summary";
import { cn } from "@/src/lib/utils";

type ActivePanel = "skills" | "goals";

type PostOutcome<T>
  = | { kind: "ok"; data: T }
    | { kind: "rejected"; error: string; field?: string }
    | { kind: "uncertain" };

type Unconfirmed = { key: string; match: (list: Skill[]) => boolean };

/**
 * The session expired or was revoked. The 401 response cleared the cookie, so
 * the proxy lets the login page open; a full navigation drops this account's state.
 */
function signInAgain() {
  window.location.assign("/login");
}

/**
 * A 4xx means the server refused the request and stored nothing. A network
 * failure, a 5xx or an unreadable success leaves the outcome uncertain.
 */
async function sendJson<T>(method: "POST" | "PATCH", url: string, body: unknown): Promise<PostOutcome<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  catch {
    return { kind: "uncertain" };
  }
  if (res.status === 401)
    signInAgain();
  const data = await res.json().catch(() => null);
  if (res.ok && data)
    return { kind: "ok", data: data as T };
  if (res.status >= 400 && res.status < 500) {
    return {
      kind: "rejected",
      error: typeof data?.error === "string" ? data.error : "The request was rejected",
      field: typeof data?.field === "string" ? data.field : undefined,
    };
  }
  return { kind: "uncertain" };
}

export default function HomePage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  // Feedback for an action that failed outside a form, e.g. a checkbox.
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const activeSkills = skills.filter(skill => !skill.archivedAt);
  const archivedSkills = skills.filter(skill => skill.archivedAt);
  // An archived skill is read-only and not selectable.
  const selectedSkill = activeSkills.find(skill => skill.id === selectedSkillId) ?? null;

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
    // Archived skills too: they count in the summary and can be restored.
    const res = await fetch("/api/skills?scope=all");
    if (res.status === 401)
      signInAgain();
    if (!res.ok) {
      throw new Error("Failed to fetch skills");
    }
    const data = await res.json();
    return data.skills;
  };

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSkills(await fetchSkills());
      // The name is decoration: the dashboard still works without it.
      const me = await fetch("/api/auth/me").then(res => (res.ok ? res.json() : null)).catch(() => null);
      setEmail(typeof me?.user?.email === "string" ? me.user.email : null);
    }
    catch {
      setError("Your skills couldn't be loaded. Check your connection and try again.");
    }
    finally {
      setIsLoading(false);
    }
  };

  // Load once on mount.
  useEffect(() => {
    void load();
  }, []);

  // A create whose response was lost: checked against the list before the next create.
  const unconfirmed = useRef<Unconfirmed | null>(null);

  const reconcile = async (match: (list: Skill[]) => boolean): Promise<"saved" | "missing" | "unknown"> => {
    try {
      const list = await fetchSkills();
      setSkills(list);
      return match(list) ? "saved" : "missing";
    }
    catch {
      return "unknown";
    }
  };

  /**
   * Sends one create request. Creates are not retried automatically, so a lost
   * response is reconciled with the saved list instead: before reporting the
   * failure, and again before the next create in case the server was still
   * unreachable. `key` identifies the draft, so resubmitting an unchanged draft
   * that did reach the server does not save it twice.
   */
  const createOnce = async <T,>(
    what: string,
    key: string,
    match: (list: Skill[]) => boolean,
    send: () => Promise<PostOutcome<T>>,
    apply: (data: T) => void,
  ): Promise<SaveResult> => {
    const pending = unconfirmed.current;
    if (pending) {
      const state = await reconcile(pending.match);
      if (state === "unknown")
        return { ok: false, error: "Still can't reach the server. Your draft is kept; try again." };
      unconfirmed.current = null;
      if (state === "saved" && pending.key === key)
        return { ok: true };
    }

    const outcome = await send();
    if (outcome.kind === "ok") {
      apply(outcome.data);
      return { ok: true };
    }
    if (outcome.kind === "rejected")
      return { ok: false, error: outcome.error, field: outcome.field };

    unconfirmed.current = { key, match };
    const state = await reconcile(match);
    if (state === "unknown")
      return { ok: false, error: `Couldn't confirm whether the ${what} was saved. Your draft is kept; try again and we'll check first.` };
    unconfirmed.current = null;
    return state === "saved"
      ? { ok: true }
      : { ok: false, error: `The ${what} was not saved. Your draft is kept; try again.` };
  };

  const addSkill = (draft: NewSkill): Promise<SaveResult> => {
    const known = new Set(skills.map(skill => skill.id));
    const goalNames = draft.goals.map(goal => goal.goalName).join("\n");
    return createOnce(
      "skill",
      JSON.stringify(draft),
      list => list.some(skill => !known.has(skill.id)
        && skill.skillName === draft.skillName
        && skill.goals.map(goal => goal.goalName).join("\n") === goalNames),
      // The skill and its initial goals are saved atomically in one request.
      () => sendJson<{ skill: Skill }>("POST", "/api/skills", draft),
      data => setSkills(prev => [...prev, data.skill]),
    );
  };

  const addGoal = (skillId: string, goalName: string): Promise<SaveResult> => {
    const known = new Set(skills.find(skill => skill.id === skillId)?.goals.map(goal => goal.id));
    return createOnce(
      "goal",
      JSON.stringify([skillId, goalName]),
      list => !!list.find(skill => skill.id === skillId)?.goals.some(goal => !known.has(goal.id) && goal.goalName === goalName),
      () => sendJson<{ goal: Goal }>("POST", `/api/skills/${skillId}/goals`, { goalName }),
      ({ goal }) => setSkills(prev => prev.map(skill => skill.id !== skillId
        ? skill
        : { ...skill, goals: [...skill.goals, { id: goal.id, goalName: goal.goalName, isCompleted: goal.isCompleted }] })),
    );
  };

  /**
   * Sends one PATCH. Edits are idempotent, so after an uncertain outcome the
   * list is reloaded and the user can simply repeat the change.
   */
  const patchOnce = async <T,>(url: string, body: unknown, apply: (data: T) => void): Promise<SaveResult> => {
    const outcome = await sendJson<T>("PATCH", url, body);
    if (outcome.kind === "ok") {
      apply(outcome.data);
      return { ok: true };
    }
    // A missing or archived resource means this view is stale; so may be an uncertain one.
    await fetchSkills().then(setSkills).catch(() => {});
    if (outcome.kind === "rejected")
      return { ok: false, error: outcome.error, field: outcome.field };
    return { ok: false, error: "Couldn't confirm the change. The list was reloaded; check it and try again." };
  };

  const replaceSkill = (saved: Skill) =>
    setSkills(prev => prev.map(skill => (skill.id === saved.id ? saved : skill)));

  const editSkill = (skillId: string, edit: SkillEdit) =>
    patchOnce<{ skill: Skill }>(`/api/skills/${skillId}`, edit, ({ skill }) => replaceSkill(skill));

  const renameGoal = (goalId: string, goalName: string) =>
    patchOnce<{ goal: Goal & { skillId: string }; progress: Skill["progress"] }>(`/api/goals/${goalId}`, { goalName }, ({ goal: saved, progress }) =>
      setSkills(prev => prev.map(skill => skill.id !== saved.skillId
        ? skill
        : { ...skill, progress, goals: skill.goals.map(goal => (goal.id === saved.id ? { ...goal, goalName: saved.goalName } : goal)) })));

  // An archived goal leaves the list; its credit stays in the returned progress.
  const archiveGoal = (goalId: string) =>
    patchOnce<{ goal: Goal & { skillId: string }; progress: Skill["progress"] }>(`/api/goals/${goalId}`, { archived: true }, ({ goal: saved, progress }) =>
      setSkills(prev => prev.map(skill => skill.id !== saved.skillId
        ? skill
        : { ...skill, progress, goals: skill.goals.filter(goal => goal.id !== saved.id) })));

  const setSkillArchived = (skillId: string, archived: boolean) =>
    patchOnce<{ skill: Skill }>(`/api/skills/${skillId}`, { archived }, ({ skill }) => {
      replaceSkill(skill);
      // An archived skill is not selectable; do not reselect it on restore.
      if (archived)
        setSelectedSkillId(prev => (prev === skillId ? null : prev));
    });

  const toggleGoal = async (goalId: string) => {
    const current = skills.flatMap(skill => skill.goals).find(goal => goal.id === goalId);
    if (!current || loadingGoalIds.has(goalId)) {
      return;
    }
    setLoadingGoalIds(prev => new Set(prev).add(goalId));
    setNotice(null);

    try {
      // Send the desired state, so a retry cannot undo the first request.
      const res = await fetch(`/api/goals/${goalId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: !current.isCompleted }),
      });

      if (res.status === 401) {
        signInAgain();
        return;
      }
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
    catch {
      // The outcome is uncertain: reconcile with the server before the next action.
      const reloaded = await fetchSkills().then(setSkills).then(() => true, () => false);
      setNotice(reloaded
        ? `Couldn't save “${current.goalName}”. The list was reloaded; check it and try again.`
        : `Couldn't save “${current.goalName}” or reload the list. Check your connection and try again.`);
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
        <div role="status" className="grid justify-items-center gap-3 border-2 border-input bg-card px-10 py-8 shadow-panel">
          <ProgressBar value={40} label="Loading" className="w-40" />
          <p className="text-sm text-muted-foreground">Loading your skills...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="grid max-w-sm justify-items-center gap-4 border-2 border-destructive bg-card px-8 py-8 text-center shadow-panel">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <Button onClick={() => void load()}>
            <RotateCcw aria-hidden="true" />
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col p-3 sm:p-6 lg:p-8">
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-3 sm:gap-6">
        <Header />
        <main className="flex flex-col gap-3 sm:gap-6">
          <h1 className="sr-only">Dashboard</h1>
          <Character email={email} summary={summarizeCharacter(skills)} />

          {notice && (
            <div role="alert" className="flex items-start justify-between gap-3 border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <span>{notice}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Dismiss message" onClick={() => setNotice(null)}>
                <X />
              </Button>
            </div>
          )}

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
                skills={activeSkills}
                archivedSkills={archivedSkills}
                onRestoreSkill={skillId => setSkillArchived(skillId, false)}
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
                actions={{ toggleGoal, addGoal, renameGoal, editSkill, archiveGoal, setSkillArchived }}
                loadingGoalIds={loadingGoalIds}
              />
            </div>
          </div>
        </main>
        <SiteFooter flush />
      </div>
    </div>
  );
}
