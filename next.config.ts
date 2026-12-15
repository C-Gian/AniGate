import type { NextConfig } from "next";
import { securityHeaders } from "./src/server/security/csp";

const nextConfig: NextConfig = {
  // Non riscrivere AGENTS.md del progetto con le regole Next.js.
  agentRules: false,
  experimental: { agentUpgrade: false, agentFeedback: false },
  serverExternalPackages: ["better-sqlite3"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "s4.anilist.co" }],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
