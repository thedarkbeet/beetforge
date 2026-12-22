import type { Rank } from "@/src/entities/rank/types";

import RankBadge from "../rank-badge/rank-badge";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "../ui/select";

const ranks: Rank[] = ["S", "A", "B", "C"];

function SelectRank({ value, onValueChange }: { value?: Rank; onValueChange?: (value: Rank) => void }) {
  return (
    <Select value={value} onValueChange={val => val && onValueChange?.(val as Rank)}>
      <SelectTrigger className="w-[160px]">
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
