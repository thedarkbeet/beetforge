"use client";

import Link from "next/link";
import { useState } from "react";

import PublicHeader from "@/src/components/public-header/public-header";
import RankBadge from "@/src/components/rank-badge/rank-badge";
import SiteFooter from "@/src/components/site-footer/site-footer";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import { Label } from "@/src/components/ui/label";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    // Client-side validation
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Registration failed");
        return;
      }

      setIsSuccess(true);
      setPassword("");
      setConfirmPassword("");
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
              Create an account
            </h1>
            <p className="text-sm text-muted-foreground">
              Start leveling up your skills today
            </p>
          </div>

          {/* Success message */}
          {isSuccess && (
            <div className="space-y-3 border-2 border-primary bg-card p-5 text-center shadow-panel">
              <p className="text-sm font-medium">Account created successfully!</p>
              <p className="text-sm text-muted-foreground">
                You can now sign in with your credentials.
              </p>
              <Button asChild className="w-full">
                <Link href="/login">Go to Sign In</Link>
              </Button>
            </div>
          )}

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
                disabled={isSuccess}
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
                autoComplete="new-password"
                aria-describedby="password-hint"
                disabled={isSuccess}
              />
              <p id="password-hint" className="text-xs text-muted-foreground">
                Must be at least 8 characters. Keep it somewhere safe: password reset is not available yet, so a forgotten password cannot be recovered.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                disabled={isSuccess}
              />
            </div>

            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}

            <Button type="submit" className="w-full" disabled={isLoading || isSuccess}>
              {isLoading ? "Creating account..." : "Create account"}
            </Button>
          </form>

          {/* Footer */}
          <div className="text-center text-sm text-muted-foreground">
            Already have an account?
            {" "}
            <Link href="/login" className="text-primary underline underline-offset-4 hover:text-foreground">
              Sign in
            </Link>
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
