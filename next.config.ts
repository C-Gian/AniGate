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
    const headers = securityHeaders(process.env.NODE_ENV);
    return headers.length > 0 ? [{ source: "/:path*", headers }] : [];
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
