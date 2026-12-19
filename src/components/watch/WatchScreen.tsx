"use client";

import { createContext, useMemo, useRef, type ReactNode } from "react";

type EpisodeStart = { href: string; muted: boolean; volume: number };

export const WatchScreenContext = createContext<{
  getHost: () => HTMLDivElement | null;
  takeStart: (href: string) => EpisodeStart | null;
  setStart: (episode: EpisodeStart) => void;
} | null>(null);

/** Il nodo a schermo intero appartiene al titolo, non alla pagina dell'episodio. */
export function WatchScreen({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const start = useRef<EpisodeStart | null>(null);
  const screen = useMemo(() => ({
    getHost: () => host.current,
    takeStart(href: string) {
      const episode = start.current;
      start.current = null;
      return episode?.href === href ? episode : null;
    },
    setStart(episode: EpisodeStart) { start.current = episode; },
  }), []);
  return (
    <WatchScreenContext value={screen}>
      <div ref={host} className="group/watch fullscreen:overflow-hidden fullscreen:bg-black [&:fullscreen_[data-watch-video]]:fixed [&:fullscreen_[data-watch-video]]:inset-0 [&:fullscreen_[data-watch-video]]:z-50" data-testid="watch-screen">
        {children}
      </div>
    </WatchScreenContext>
  );
}
