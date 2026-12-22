import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // API responses are personal or carry session cookies: never store them in
  // a browser or shared cache (docs/SECURITY.md, SEC-07).
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
