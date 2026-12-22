"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import Brand from "@/src/components/brand/brand";
import { Button } from "@/src/components/ui/button";

function Header() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const handleSignOut = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
    }
    catch {
      console.error("Failed to sign out");
    }
    finally {
      setIsLoading(false);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-2 border-input bg-card px-3 py-2.5 shadow-panel sm:px-4 sm:py-3">
      <Brand href="/app" />
      <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
        <Button variant="ghost" size="sm" aria-current="page" className="text-primary">
          Main
        </Button>
        <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
          Rewards
        </Button>
        <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
          Help
        </Button>
        <span aria-hidden="true" className="mx-1 hidden h-6 w-0.5 bg-input sm:block" />
        <Button
          variant="outline"
          size="sm"
          onClick={handleSignOut}
          disabled={isLoading}
        >
          {isLoading ? "..." : "Sign Out"}
        </Button>
      </nav>
    </header>
  );
}

export default Header;
