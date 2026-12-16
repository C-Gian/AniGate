"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub, type SourceLink } from "@/components/player/Player";
import { Switch } from "@/components/ui/switch";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { cn } from "@/lib/utils";
import type { WatchlistState } from "@/lib/watchlist-states";

export type { SourceLink };

type ToggleKey = "autoplay" | "autoplayNext" | "autoSkip";
const TOGGLES: { key: ToggleKey; label: string; hint: string }[] = [
  { key: "autoplay", label: "Auto play", hint: "Avvia l'episodio appena è pronto" },
  { key: "autoplayNext", label: "Auto next", hint: "Alla fine passa all'episodio successivo" },
  { key: "autoSkip", label: "Auto skip", hint: "Salta l'opening di questo anime, se il suo punto è già noto" },
];

type Props = {
  player: {
    mediaId: number;
    episode: number;
    src: string;
    subs: PlayerSub[];
    startAt: number;
    openingAt: number | null;
    nextHref: string | null;
    nextEpisode: number | null;
  } | null;
  /** Messaggio al posto del player quando l'episodio non si può riprodurre. */
  unavailable: React.ReactNode;
  options: PlayerOptions;
  sources: SourceLink[];
  /** Titolo e suo stato in lista, per il selettore della riga opzioni (task 008). */
  mediaId: number;
  listState: WatchlistState | null;
};

/** Sorgenti fuori dal player: solo quando il player non c'è (episodio non riproducibile). */
function SourceList({ sources }: { sources: SourceLink[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1" data-testid="source-selector">
      <p className="text-caption text-ink-subtle">Episodio non funziona? Prova un&apos;altra sorgente.</p>
      <ul className="flex flex-wrap gap-1 rounded-full border border-line bg-surface-0 p-1" aria-label="Sorgenti">
        {sources.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              aria-current={s.current ? "true" : undefined}
              className={cn(
                "inline-flex h-7 items-center rounded-full px-3 text-caption font-semibold transition-colors duration-150",
                s.current ? "bg-primary text-on-primary" : "text-ink-muted hover:bg-surface-200 hover:text-ink",
              )}
            >
              {s.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Area del player (task 006, task 008): il player con le sorgenti in
 * sovraimpressione e, sotto, una riga sottile con i toggle Auto play / Auto
 * next / Auto skip (preferenze sincronizzate) e lo stato del titolo in lista
 * (stessa azione della watchlist, quindi sincronizzato).
 */
export function PlayerArea({ player, unavailable, options, sources, mediaId, listState }: Props) {
  const [values, setValues] = useState<Record<ToggleKey, boolean>>({
    autoplay: options.autoplay,
    autoplayNext: options.autoplayNext,
    autoSkip: options.autoSkip,
  });
  const [, start] = useTransition();
  const toggle = (key: ToggleKey, value: boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    start(() => setPlayerOptionAction(key, value));
  };

  return (
    <div className="flex flex-col gap-2">
      {player ? (
        <Player {...player} options={{ ...options, ...values }} sources={sources} />
      ) : (
        <>
          {unavailable}
          {sources.length > 0 && <SourceList sources={sources} />}
        </>
      )}
      <div
        className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 rounded-full border border-line bg-surface-100 py-1 pr-1.5 pl-4"
        data-testid="player-options"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1" role="group" aria-label="Opzioni di riproduzione">
          {TOGGLES.map((t) => (
            <label key={t.key} className="flex cursor-pointer items-center gap-1.5 text-caption font-semibold text-ink-muted" title={t.hint}>
              <Switch size="sm" checked={values[t.key]} aria-label={t.label} onCheckedChange={(v) => toggle(t.key, v)} />
              {t.label}
            </label>
          ))}
        </div>
        <div className="ml-auto">
          <AddToListMenu mediaId={mediaId} state={listState} variant="compact" testId="player-list-state" />
        </div>
      </div>
    </div>
  );
}
