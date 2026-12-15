"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub } from "@/components/player/Player";
import { Switch } from "@/components/ui/switch";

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
 * Colonna centrale (task 006): player, toggle Auto play / Auto next / Auto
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
    <div className="space-y-3">
      {player ? <Player {...player} options={{ ...options, ...values }} /> : unavailable}
      <div className="flex flex-wrap gap-4 text-sm" role="group" aria-label="Opzioni di riproduzione">
        {TOGGLES.map((t) => (
          <label key={t.key} className="flex items-center gap-2" title={t.hint}>
            <Switch checked={values[t.key]} aria-label={t.label} onCheckedChange={(v) => toggle(t.key, v)} />
            {t.label}
          </label>
        ))}
      </div>
      <div className="space-y-1 rounded-md border p-3 text-sm" data-testid="source-selector">
        <p className="text-muted-foreground">Episodio non funziona? Prova un&apos;altra sorgente.</p>
        {sources.length === 0 ? (
          <p className="text-muted-foreground">Nessuna sorgente disponibile per questo episodio.</p>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Sorgenti">
            {sources.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  aria-current={s.current ? "true" : undefined}
                  className={`inline-block rounded-md border px-3 py-1 ${s.current ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
                >
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
