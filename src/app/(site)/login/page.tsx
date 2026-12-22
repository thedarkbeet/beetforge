"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import PublicHeader from "@/src/components/public-header/public-header";
import RankBadge from "@/src/components/rank-badge/rank-badge";
import SiteFooter from "@/src/components/site-footer/site-footer";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Login failed");
        return;
      }

      router.push("/app");
      router.refresh();
    }
    catch {
      setError("Something went wrong. Please try again.");
    }
    finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Header */}
      <PublicHeader />

      {/* Main */}
      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-[400px] space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <h1 className="font-pixel text-[28px] leading-8 font-semibold">
              Welcome back
            </h1>
            <p className="text-sm text-muted-foreground">
              Sign in to continue leveling up your skills
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4 border-2 border-input bg-card p-5 shadow-panel sm:p-6">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </div>

            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          {/* Footer */}
          <div className="text-center text-sm text-muted-foreground">
            Don&apos;t have an account?
            {" "}
            <Link href="/register" className="text-primary underline underline-offset-4 hover:text-foreground">
              Create one
            </Link>
            <p className="mt-2 text-xs">
              Password reset is not available yet. A forgotten password cannot be recovered.
            </p>
          </div>

          {/* Branding */}
          <div className="flex items-center justify-center gap-1.5">
            <RankBadge rank="S" size="xs" />
            <RankBadge rank="A" size="xs" />
            <RankBadge rank="B" size="xs" />
            <RankBadge rank="C" size="xs" />
            <span className="ml-1.5 text-xs text-muted-foreground">— Level up your life</span>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
