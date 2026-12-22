import type { Rank } from "@/src/entities/rank/types";

import { XP_BY_RANK } from "@/src/entities/progression/rules";
import { rankDifficulty } from "@/src/entities/rank/tokens";

import RankBadge from "../rank-badge/rank-badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "../ui/select";

const ranks: Rank[] = ["S", "A", "B", "C"];

type SelectRankProps = {
  id?: string;
  value?: Rank;
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  onValueChange?: (value: Rank) => void;
};

function SelectRank({ id, value, invalid, disabled, describedBy, onValueChange }: SelectRankProps) {
  return (
    <Select value={value} disabled={disabled} onValueChange={val => val && onValueChange?.(val as Rank)}>
      <SelectTrigger id={id} aria-invalid={invalid || undefined} aria-describedby={describedBy} className="w-full sm:w-[260px]">
        <SelectValue placeholder="Select a rank" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Difficulty of mastery</SelectLabel>
          {ranks.map(rank => (
            <SelectItem key={rank} value={rank}>
              <RankBadge rank={rank} size="xs" />
              {`${rank} · ${rankDifficulty[rank]}`}
              <span className="text-xs text-muted-foreground">{`${XP_BY_RANK[rank]} XP/goal`}</span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** One-line explanation shown under every rank selector. */
export function RankHint({ id }: { id: string }) {
  return (
    <p id={id} className="text-xs text-muted-foreground">
      Rank is how hard the skill is to master. It sets the XP per completed goal; every 4 goals is a level at any rank.
    </p>
  );
}

export default SelectRank;
