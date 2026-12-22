export type Credentials = { email: string; password: string };

/**
 * Reads `{ email, password }` for registration and login. Both must be strings;
 * other types and malformed JSON (passed in as null) are rejected instead of
 * coerced. The email is trimmed and lowercased, the password kept as entered.
 */
export function parseCredentials(body: unknown): Credentials | null {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return null;
  const { email, password } = body as Record<string, unknown>;
  if ((email !== undefined && typeof email !== "string") || (password !== undefined && typeof password !== "string"))
    return null;
  return { email: (email ?? "").trim().toLowerCase(), password: password ?? "" };
}
