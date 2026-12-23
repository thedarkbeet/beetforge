/**
 * Server error logging for production visibility (BF-20, SEC-07). Writes one
 * JSON line per failure to the platform log: the event, the error class and a
 * machine code (a Prisma `P####` or PostgreSQL SQLSTATE). The error message is
 * never logged: Prisma validation messages echo query arguments, which can
 * hold emails, names or goal text.
 */
export function logServerError(event: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  const raw = typeof error === "object" && error !== null && "code" in error ? (error as { code: unknown }).code : undefined;
  // Prisma codes (P2002) and SQLSTATEs (40P01) are both five uppercase characters.
  const code = typeof raw === "string" && /^[0-9A-Z]{5}$/.test(raw) ? raw : undefined;
  console.error(JSON.stringify({ level: "error", event, error: name, ...(code && { code }) }));
}
