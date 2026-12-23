import type { NextConfig } from "next";

import { STATIC_SECURITY_HEADERS } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Framing, MIME sniffing, referrer and feature restrictions for every
        // response (BF-17). The page CSP carries a nonce and comes from the proxy.
        source: "/:path*",
        headers: [...STATIC_SECURITY_HEADERS],
      },
      {
        // API responses are personal or carry session cookies: never store them in
        // a browser or shared cache (docs/SECURITY.md, SEC-07).
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
