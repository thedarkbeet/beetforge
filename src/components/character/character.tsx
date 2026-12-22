import ProgressBar from "../progress-bar/progress-bar";

// Placeholder until BF-11 defines what the character summarizes.
const xp = 720;
const xpToNext = 1850;

function Character() {
  return (
    <section aria-label="Character" className="flex items-center gap-3 border-2 border-input bg-card p-3 shadow-panel sm:gap-5 sm:p-5">
      <div aria-hidden="true" className="pixel-avatar size-14 shrink-0 border-2 border-input bg-muted" />
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-pixel text-xl leading-6 font-semibold">Siri</span>
          <span className="text-sm text-muted-foreground">
            Level
            {" "}
            <strong className="font-mono font-medium text-foreground">10</strong>
          </span>
        </div>
        <ProgressBar value={(xp / xpToNext) * 100} label="Character XP" />
        <div className="flex justify-between gap-2 text-xs text-muted-foreground">
          <span>Character XP</span>
          <span className="font-mono tabular-nums">{`${xp} / ${xpToNext}`}</span>
        </div>
      </div>
    </section>
  );
}

export default Character;
