import { cn } from "@/src/lib/utils";

type ProgressBarProps = {
  /** Filled share, 0–100. */
  value: number;
  tone?: "xp" | "level";
  variant?: "framed" | "thin";
  label: string;
  className?: string;
};

/** Segmented progress bar. Numbers belong in a caption beside it, never inside. */
function ProgressBar({ value, tone = "xp", variant = "framed", label, className }: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn(
        "relative",
        variant === "framed" ? "h-3.5 border-2 border-input bg-background p-0.5" : "h-1.5 bg-xp-track",
        className,
      )}
    >
      <div
        className={cn(
          "h-full transition-[width] duration-300 motion-reduce:transition-none",
          variant === "framed" ? "segmented" : "segmented-thin",
          tone === "xp" ? "bg-xp-fill" : "bg-level-fill",
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export default ProgressBar;
