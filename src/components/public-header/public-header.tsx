import Link from "next/link";

import Brand from "../brand/brand";
import { Button } from "../ui/button";

export default function PublicHeader() {
  return (
    <header className="border-b-2 border-input bg-card">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8 sm:py-4">
        <Brand className="sm:text-2xl" />
        <nav className="flex gap-4">
          <Button asChild variant="outline" size="sm">
            <Link href="/login">Sign In</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
