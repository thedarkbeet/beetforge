import Image from "next/image";

import { cn } from "@/src/lib/utils";

/**
 * Page footer without a divider, so it sits on the background. BeetForge runs
 * at beetforge.thebeet.dev, so the footer links back to the main site.
 * `flush` drops the page gutter for use inside an already padded container.
 */
function SiteFooter({ flush = false }: { flush?: boolean }) {
  return (
    <footer className="mt-auto shrink-0 py-4">
      <div className={cn("mx-auto flex w-full flex-col items-center gap-2 text-xs text-muted-foreground sm:flex-row sm:justify-between", !flush && "max-w-6xl px-4 sm:px-8")}>
        <span>BeetForge © 2026</span>
        <a
          href="https://thebeet.dev"
          className="inline-flex items-center gap-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <Image src="/thebeet-logo.svg" alt="" width={18} height={18} unoptimized className="size-[18px]" />
          <span>
            Part of
            {" "}
            <span className="font-pixel font-semibold text-foreground">The Beet Family</span>
          </span>
        </a>
      </div>
    </footer>
  );
}

export default SiteFooter;
