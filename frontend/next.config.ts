import type { NextConfig } from "next";

// In production Nginx routes /api and /ws to the Go backend. In development the
// Next dev server proxies /api; the WebSocket connects straight to BACKEND_URL
// (see NEXT_PUBLIC_WS_URL in .env.development).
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
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
