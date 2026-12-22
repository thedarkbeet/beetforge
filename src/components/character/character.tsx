import type { CharacterSummary } from "@/src/entities/character/summary";

/**
 * The signed-in account at a glance (BF-11): skills and completed goals. Each
 * skill keeps its own level and XP; there is no global level (docs/PRODUCT.md).
 */
function Character({ email, summary }: { email: string | null; summary: CharacterSummary }) {
  const isEmpty = summary.skills === 0 && summary.archivedSkills === 0;
  const stats = [
    {
      label: "Skills",
      value: summary.skills,
      note: summary.archivedSkills > 0 ? `+${summary.archivedSkills} archived` : null,
    },
    {
      label: "Completed goals",
      value: summary.completedGoals,
      note: summary.archivedCompletedGoals > 0 ? `${summary.archivedCompletedGoals} archived` : null,
    },
    { label: "Open goals", value: summary.openGoals, note: null },
  ];

  return (
    <section aria-labelledby="character-heading" className="flex flex-col gap-3 border-2 border-input bg-card p-3 shadow-panel sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      <div className="flex min-w-0 items-center gap-3 sm:flex-1">
        <div aria-hidden="true" className="pixel-avatar size-14 shrink-0 border-2 border-input bg-muted" />
        <div className="min-w-0">
          <h2 id="character-heading" className="truncate font-pixel text-lg leading-6 font-semibold sm:text-xl">
            {email ?? "Your character"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {isEmpty ? "Add your first skill to start tracking goals." : "Progress across your skills"}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 sm:w-[24rem]">
        {stats.map(stat => (
          <div key={stat.label} className="grid content-start gap-0.5 border-2 border-input bg-background px-2.5 py-2">
            <dt className="text-[11px] leading-4 text-muted-foreground">{stat.label}</dt>
            <dd className="font-mono text-xl leading-6 font-medium text-foreground tabular-nums">{stat.value}</dd>
            {stat.note && <dd className="text-[11px] leading-4 text-muted-foreground">{stat.note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

export default Character;
