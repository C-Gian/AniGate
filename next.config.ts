import type { NextConfig } from "next";
import { securityHeaders } from "./src/server/security/csp";

const nextConfig: NextConfig = {
  // Non riscrivere AGENTS.md del progetto con le regole Next.js.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    agentFeedback: false,
    // Import del backup JSON da Impostazioni (SPEC §18): fino a 10 MB.
    serverActions: { bodySizeLimit: "11mb" },
  },
  serverExternalPackages: ["better-sqlite3", "bonjour-service"],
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
