import type { Rank } from "@/src/entities/rank/types";

import { getRankBgColor } from "@/src/entities/rank/ui/get-rank-color";
import { cn } from "@/src/lib/utils";

const sizeClasses = {
  xs: "size-5 text-xs",
  sm: "size-6 text-sm",
  md: "size-8 text-base",
  lg: "size-11 text-[22px]",
  pill: "h-6 w-12 text-base",
} as const;

type RankBadgeProps = {
  rank: Rank;
  size?: keyof typeof sizeClasses;
  className?: string;
};

/** A rank letter on a bevelled tile of its rank color. */
function RankBadge({ rank, size = "md", className }: RankBadgeProps) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center font-pixel leading-none text-on-rank shadow-bevel",
        sizeClasses[size],
        getRankBgColor(rank),
        className,
      )}
    >
      {rank}
    </span>
  );
}

export default RankBadge;
