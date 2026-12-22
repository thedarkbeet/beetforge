import Link from "next/link";

import { cn } from "@/src/lib/utils";

/** The BeetForge wordmark: four rank squares and the name in the pixel face. */
function Brand({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 font-pixel text-xl leading-6 font-semibold text-foreground sm:text-[22px]", className)}>
      <span aria-hidden="true" className="grid grid-cols-2 gap-0.5">
        <span className="size-2 bg-rank-s" />
        <span className="size-2 bg-rank-a" />
        <span className="size-2 bg-rank-b" />
        <span className="size-2 bg-rank-c" />
      </span>
      BeetForge
    </Link>
  );
}

export default Brand;
