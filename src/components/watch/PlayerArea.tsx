"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub } from "@/components/player/Player";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type ToggleKey = "autoplay" | "autoplayNext" | "autoSkip";
const TOGGLES: { key: ToggleKey; label: string; hint: string }[] = [
  { key: "autoplay", label: "Auto play", hint: "Avvia l'episodio appena è pronto" },
  { key: "autoplayNext", label: "Auto next", hint: "Alla fine passa all'episodio successivo" },
  { key: "autoSkip", label: "Auto skip", hint: "Salta l'opening dal punto in cui l'hai saltato a mano con «85 s»" },
];

export type SourceLink = { label: string; href: string; current: boolean };

type Props = {
  player: {
    mediaId: number;
    anilistId: number;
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
};

/**
 * Area del player (task 006, aspetto task 007: barra sotto il video): player, toggle Auto play / Auto next / Auto
 * skip (preferenze sincronizzate) e selettore della sorgente.
 */
export function PlayerArea({ player, unavailable, options, sources }: Props) {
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
    <div className="flex flex-col gap-3">
      {player ? <Player {...player} options={{ ...options, ...values }} /> : unavailable}
      <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface-100 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2" role="group" aria-label="Opzioni di riproduzione">
          {TOGGLES.map((t) => (
            <label key={t.key} className="flex cursor-pointer items-center gap-2 text-body-sm font-semibold text-ink-muted" title={t.hint}>
              <Switch checked={values[t.key]} aria-label={t.label} onCheckedChange={(v) => toggle(t.key, v)} />
              {t.label}
            </label>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:items-end" data-testid="source-selector">
          <p className="text-caption text-ink-subtle">Episodio non funziona? Prova un&apos;altra sorgente.</p>
          {sources.length === 0 ? (
            <p className="text-body-sm text-ink-muted">Nessuna sorgente disponibile per questo episodio.</p>
          ) : (
            <ul className="flex flex-wrap gap-1 rounded-full border border-line bg-surface-0 p-1" aria-label="Sorgenti">
              {sources.map((s) => (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    aria-current={s.current ? "true" : undefined}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-caption font-semibold transition-colors duration-150",
                      s.current ? "bg-primary text-on-primary" : "text-ink-muted hover:bg-surface-200 hover:text-ink",
                    )}
                  >
                    {s.current && <span aria-hidden className="size-1.5 rounded-full bg-success" />}
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
