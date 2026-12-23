/**
 * Browser security headers (BF-17). The static ones apply to every response
 * through next.config; the Content Security Policy carries a per-request
 * nonce and is set by the proxy on pages.
 */
export const STATIC_SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
] as const;

export type CspOptions = {
  nonce: string;
  /** `next dev`: React needs eval for debugging features. */
  dev?: boolean;
  /** Vercel preview deployments inject the Vercel toolbar from vercel.live. */
  preview?: boolean;
};

/**
 * Builds the page Content Security Policy. Next.js reads the nonce from the
 * request's CSP header and applies it to its own inline and chunk scripts,
 * so scripts need no 'unsafe-inline'. Styles keep 'unsafe-inline' for the
 * style attributes React and Radix render; fonts and images are self-hosted.
 */
export function buildContentSecurityPolicy({ nonce, dev = false, preview = false }: CspOptions): string {
  const vercelLive = preview ? ["https://vercel.live"] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, ...(dev ? ["'unsafe-eval'"] : []), ...vercelLive],
    "style-src": ["'self'", "'unsafe-inline'", ...vercelLive],
    "img-src": ["'self'", "data:", "blob:", ...(preview ? ["https://vercel.live", "https://vercel.com"] : [])],
    "font-src": ["'self'", ...(preview ? ["https://vercel.live", "https://assets.vercel.com"] : [])],
    "connect-src": ["'self'", ...(preview ? ["https://vercel.live", "wss://ws-us3.pusher.com"] : [])],
    "frame-src": preview ? ["https://vercel.live"] : ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}

/** A fresh, unguessable nonce for one response. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
