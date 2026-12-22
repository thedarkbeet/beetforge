import type { Rank } from "@/src/entities/rank/types";

import RankBadge from "../rank-badge/rank-badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "../ui/select";

const ranks: Rank[] = ["S", "A", "B", "C"];

type SelectRankProps = {
  id?: string;
  value?: Rank;
  invalid?: boolean;
  disabled?: boolean;
  onValueChange?: (value: Rank) => void;
};

function SelectRank({ id, value, invalid, disabled, onValueChange }: SelectRankProps) {
  return (
    <Select value={value} disabled={disabled} onValueChange={val => val && onValueChange?.(val as Rank)}>
      <SelectTrigger id={id} aria-invalid={invalid || undefined} className="w-[160px]">
        <SelectValue placeholder="Select a rank" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Select a rank</SelectLabel>
          {ranks.map(rank => (
            <SelectItem key={rank} value={rank}>
              <RankBadge rank={rank} size="xs" />
              {rank}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export default SelectRank;
