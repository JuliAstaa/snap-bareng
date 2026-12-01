import type { NextConfig } from "next";

// Next is the only public entry point: /api and /ws are proxied to the Go backend
// (WebSocket upgrades included). Rewrites are fixed at BUILD time, so BACKEND_URL
// must be set when running `next build` (the Dockerfile does this).
// In dev the WebSocket connects straight to the backend (NEXT_PUBLIC_WS_URL in
// .env.development) so Turbopack HMR and the room socket don't share a proxy.
const backend = process.env.BACKEND_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/ws/:path*", destination: `${backend}/ws/:path*` },
    ];
  },
};

export default nextConfig;
