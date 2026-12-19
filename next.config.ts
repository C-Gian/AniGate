import type { NextConfig } from "next";
import { TVDB_ARTWORK_HOST } from "./src/config/totally";
import { securityHeaders } from "./src/server/security/csp";

const nextConfig: NextConfig = {
  // Non riscrivere AGENTS.md del progetto con le regole Next.js.
  agentRules: false,
  logging: { incomingRequests: { ignore: [/^\/api\/proxy(?:\?|$)/] } },
  experimental: {
    agentUpgrade: false,
    agentFeedback: false,
    // Import del backup JSON da Impostazioni (SPEC §18): fino a 10 MB.
    serverActions: { bodySizeLimit: "11mb" },
    // Task 008: le pagine visitate restano nella cache del router per 30 s, così
    // tornare alla home (link o indietro) non rifà tutto. Le modifiche
    // (server action con revalidatePath, sync, uscita dal player) la svuotano.
    staleTimes: { dynamic: 30 },
  },
  serverExternalPackages: ["better-sqlite3", "bonjour-service"],
  images: {
    // Task 014: anche le copertine TMDB della libreria To:Tally (pagina Watchlist), scaricate dal server.
    remotePatterns: [
      { protocol: "https", hostname: "s4.anilist.co" },
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: TVDB_ARTWORK_HOST, port: "", pathname: "/banners/**", search: "" },
    ],
    // 95 per i banner dell'hero, 85 per la copertina mobile, 75 per le altre immagini.
    qualities: [75, 85, 95],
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
