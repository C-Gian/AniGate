"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub, type SourceLink } from "@/components/player/Player";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { LinkToTotally } from "@/components/watchlist/LinkToTotally";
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
  /** Titolo solo su AniGate (senza ID TMDB): niente "On hold" (task 014). */
  listExtraOnly: boolean;
  /** Task 015: collegamento a To:Tally del titolo (query della ricerca = titolo; manuale se scelto a mano). */
  link: { anilistId: number; query: string; manual: string | null };
  /** Numero e uscita (ISO UTC) del prossimo episodio secondo AniList. */
  nextAiring: { episode: number; airingAt: string } | null;
  previousHref: string | null;
  nextHref: string | null;
  /** Aperta dal pulsante Info (task 009): niente autoplay solo per questa apertura, la preferenza resta com'è. */
  suppressAutoplay?: boolean;
};

/**
 * Sorgenti fuori dal player: solo quando il player non c'è (episodio non
 * riproducibile). Task 012 (solo aspetto): voci compatte che vanno a capo,
 * la corrente piena.
 */
function SourceList({ sources }: { sources: SourceLink[] }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1" data-testid="source-selector">
      <p className="text-caption text-ink-subtle">{t("player.trySource")}</p>
      <ul className="flex max-w-full min-w-0 flex-wrap gap-1.5" aria-label={t("player.sources")}>
        {sources.map((s) => (
          <li key={s.href} className="max-w-full min-w-0">
            <Link
              href={s.href}
              aria-current={s.current ? "true" : undefined}
              className={cn(
                "inline-flex h-10 max-w-full items-center rounded-md border px-3 text-caption font-semibold transition-colors duration-150 sm:h-8 sm:px-2.5",
                s.current ? "border-primary bg-primary text-on-primary" : "border-line bg-surface-200 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <span className="truncate">{s.label}</span>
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
const EPISODE_BUTTON = "h-10 min-w-10 rounded-full px-3 text-caption";

export function PlayerArea({
  player, unavailable, options, sources, mediaId, listState, listExtraOnly, link,
  nextAiring, previousHref, nextHref, suppressAutoplay = false,
}: Props) {
  const [values, setValues] = useState<Record<ToggleKey, boolean>>({
    autoplay: options.autoplay,
    autoplayNext: options.autoplayNext,
    autoSkip: options.autoSkip,
  });
  const [, start] = useTransition();
  const advanceRef = useRef<(() => void) | null>(null);
  const { t, f } = useI18n();
  const toggle = (key: ToggleKey, value: boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    start(() => setPlayerOptionAction(key, value));
  };

  return (
    <div className="flex flex-col gap-2">
      {player ? (
        <Player {...player} advanceRef={advanceRef} options={{ ...options, ...values, autoplay: values.autoplay && !suppressAutoplay }} sources={sources} />
      ) : (
        <>
          {unavailable}
          {sources.length > 0 && <SourceList sources={sources} />}
        </>
      )}
      <div
        className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line bg-surface-100 py-1 pr-1.5 pl-4 sm:rounded-full"
        data-testid="player-options"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1" role="group" aria-label={t("player.options")}>
          {TOGGLES.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-1.5 text-caption font-semibold text-ink-muted max-sm:min-h-10" title={t(o.hint)}>
              <Switch size="sm" checked={values[o.key]} aria-label={t(o.label)} onCheckedChange={(v) => toggle(o.key, v)} />
              {t(o.label)}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("player.episodeNavigation")}>
          {([
            { href: previousHref, label: "player.previous" },
            { href: nextHref, label: "player.next" },
          ] as const).map(({ href, label }) => (
            href ? (
              <Button key={label} asChild variant="soft" className={EPISODE_BUTTON}>
                <Link
                  href={href}
                  onNavigate={label === "player.next" ? (event) => {
                    if (!advanceRef.current) return;
                    event.preventDefault();
                    advanceRef.current();
                  } : undefined}
                >
                  {t(label)}
                </Link>
              </Button>
            ) : (
              <Button key={label} type="button" disabled variant="soft" className={EPISODE_BUTTON}>
                {t(label)}
              </Button>
            )
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {nextAiring && (
            <p className="flex flex-wrap items-baseline gap-x-1.5" data-testid="next-episode">
              <span className="text-caption text-ink-muted">{t("player.nextEpisode")}</span>
              <span aria-hidden className="text-caption text-ink-muted">·</span>
              <time dateTime={nextAiring.airingAt} className="text-body-sm font-semibold text-ink" suppressHydrationWarning>
                {t("player.nextAiring", { n: nextAiring.episode, date: f.slashDateTime(nextAiring.airingAt) })}
              </time>
            </p>
          )}
          <LinkToTotally anilistId={link.anilistId} query={link.query} extraOnly={listExtraOnly} manual={link.manual} />
          <AddToListMenu mediaId={mediaId} state={listState} extraOnly={listExtraOnly} variant="compact" testId="player-list-state" />
        </div>
      </div>
    </div>
  );
}
