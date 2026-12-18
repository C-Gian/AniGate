"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub, type SourceLink } from "@/components/player/Player";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Switch } from "@/components/ui/switch";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { cn } from "@/lib/utils";
import type { MessageKey } from "@/i18n";
import type { WatchlistState } from "@/lib/watchlist-states";

export type { SourceLink };

type ToggleKey = "autoplay" | "autoplayNext" | "autoSkip";
const TOGGLES: { key: ToggleKey; label: MessageKey; hint: MessageKey }[] = [
  { key: "autoplay", label: "player.autoplay", hint: "player.autoplayHint" },
  { key: "autoplayNext", label: "player.autoNext", hint: "player.autoNextHint" },
  { key: "autoSkip", label: "player.autoSkip", hint: "player.autoSkipHint" },
];

type Props = {
  player: {
    mediaId: number;
    episode: number;
    src: string;
    subs: PlayerSub[];
    startAt: number;
    openingAt: number | null;
    intro: { start: number; end: number } | null;
    outro: { start: number; end: number } | null;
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
  /** Uscita del prossimo episodio (ISO UTC), se AniList la conosce (task 009). */
  nextAiringAt: string | null;
  /** Aperta dal pulsante Info (task 009): niente autoplay solo per questa apertura, la preferenza resta com'è. */
  suppressAutoplay?: boolean;
};

/** Sorgenti fuori dal player: solo quando il player non c'è (episodio non riproducibile). */
function SourceList({ sources }: { sources: SourceLink[] }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1" data-testid="source-selector">
      <p className="text-caption text-ink-subtle">{t("player.trySource")}</p>
      <ul className="flex flex-wrap gap-1 rounded-full border border-line bg-surface-0 p-1" aria-label={t("player.sources")}>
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
export function PlayerArea({ player, unavailable, options, sources, mediaId, listState, nextAiringAt, suppressAutoplay = false }: Props) {
  const [values, setValues] = useState<Record<ToggleKey, boolean>>({
    autoplay: options.autoplay,
    autoplayNext: options.autoplayNext,
    autoSkip: options.autoSkip,
  });
  const [, start] = useTransition();
  const { t, f } = useI18n();
  const toggle = (key: ToggleKey, value: boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    start(() => setPlayerOptionAction(key, value));
  };

  return (
    <div className="flex flex-col gap-2">
      {player ? (
        <Player {...player} options={{ ...options, ...values, autoplay: values.autoplay && !suppressAutoplay }} sources={sources} />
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1" role="group" aria-label={t("player.options")}>
          {TOGGLES.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-1.5 text-caption font-semibold text-ink-muted" title={t(o.hint)}>
              <Switch size="sm" checked={values[o.key]} aria-label={t(o.label)} onCheckedChange={(v) => toggle(o.key, v)} />
              {t(o.label)}
            </label>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {nextAiringAt && (
            // Ora locale del PC, 24 ore (server e browser sono sulla stessa macchina).
            <p className="text-caption font-semibold text-ink-muted" data-testid="next-episode" suppressHydrationWarning>
              {t("player.nextEpisode", { date: f.slashDateTime(nextAiringAt) })}
            </p>
          )}
          <AddToListMenu mediaId={mediaId} state={listState} variant="compact" testId="player-list-state" />
        </div>
      </div>
    </div>
  );
}
