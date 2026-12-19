"use client";

import { FastForward, Play, SkipBack, SkipForward, WandSparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState, useTransition, type RefObject } from "react";
import { setPlayerOptionAction } from "@/app/_actions";
import { Player, type PlayerOptions, type PlayerSub, type ResolvedPlayback, type SourceLink } from "@/components/player/Player";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MessageKey } from "@/i18n";

export type { SourceLink };

type ToggleKey = "autoplay" | "autoplayNext" | "autoSkip";
const TOGGLES = [
  { key: "autoplay", label: "player.autoplay", hint: "player.autoplayHint", icon: Play },
  { key: "autoplayNext", label: "player.autoNext", hint: "player.autoNextHint", icon: FastForward },
  { key: "autoSkip", label: "player.autoSkip", hint: "player.autoSkipHint", icon: WandSparkles },
] as const satisfies readonly { key: ToggleKey; label: MessageKey; hint: MessageKey; icon: typeof Play }[];

type Props = {
  player: {
    mediaId: number;
    episode: number;
    src: string | null;
    subs: PlayerSub[];
    startAt: number;
    sourceKey?: string;
    initialError?: string;
    openingAt: number | null;
    intro: { start: number; end: number } | null;
    outro: { start: number; end: number } | null;
    nextHref: string | null;
    nextEpisode: number | null;
  } | null;
  /** Messaggio al posto del player quando l'episodio non si può riprodurre. */
  unavailable: React.ReactNode;
  episode: number;
  initialNotice?: string;
  options: PlayerOptions;
  sources: SourceLink[];
  providers: SourceLink[];
  /** Numero e uscita (ISO UTC) del prossimo episodio secondo AniList. */
  nextAiring: { episode: number; airingAt: string } | null;
  previousHref: string | null;
  nextHref: string | null;
  /** Aperta dal pulsante Info (task 009): niente autoplay solo per questa apertura, la preferenza resta com'è. */
  suppressAutoplay?: boolean;
};

function sourceAudio(label: string) {
  const words = label.toUpperCase().split(/[^A-Z]+/);
  if (words.includes("SUB")) return "SUB" as const;
  if (words.includes("DUB")) return "DUB" as const;
  return null;
}

function SourceList({ sources, episode, rowRef, select }: {
  sources: SourceLink[];
  episode: number;
  rowRef: RefObject<HTMLDivElement | null>;
  select?: (key: string) => void;
}) {
  const { t } = useI18n();
  const entries = sources.map((source, index) => ({ source, index, audio: sourceAudio(source.label) }));
  const sub = entries.find((entry) => entry.audio === "SUB");
  const dub = entries.find((entry) => entry.audio === "DUB");
  const activeAudio = entries.find(({ source }) => source.current)?.audio ?? sub?.audio;
  const visible = sub && dub ? entries.filter(({ audio }) => audio === null || audio === activeAudio) : entries;
  const navigate = (source: SourceLink) => select ? (event: { preventDefault(): void }) => {
    event.preventDefault();
    if (!source.current) select(source.key);
  } : undefined;
  return (
    <div ref={rowRef} className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-1 pt-1 pb-3" data-testid="source-selector" tabIndex={-1}>
      <div>
        <p className="text-body-sm font-bold">{t("player.watchingEpisode", { n: episode })}</p>
        <p className="mt-1 text-micro font-semibold tracking-wider text-ink-subtle uppercase">{t("player.trySource")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sub && dub && (
          <div className="flex rounded-full border border-line bg-surface-100 p-0.5" role="group" aria-label={t("player.audio")}>
            {[sub, dub].map(({ source, audio }) => (
              <Link key={audio} href={source.href} onNavigate={navigate(source)} aria-current={activeAudio === audio ? "true" : undefined} className={cn(
                "rounded-full px-3 py-1.5 text-caption font-bold",
                activeAudio === audio ? "bg-primary text-on-primary" : "text-ink-muted hover:text-ink",
              )}>{audio}</Link>
            ))}
          </div>
        )}
        <ul className="flex max-w-full min-w-0 flex-wrap gap-1.5" aria-label={t("player.sources")}>
          {visible.map(({ source: s, index }) => (
            <li key={s.href} className="max-w-full min-w-0">
              <Link
                href={s.href}
                onNavigate={navigate(s)}
                title={s.label}
                aria-current={s.current ? "true" : undefined}
                className={cn(
                  "inline-flex h-8 max-w-full items-center rounded-full border px-3 text-caption font-semibold uppercase transition-colors duration-150",
                  s.current ? "border-primary bg-primary text-on-primary" : "border-line bg-surface-200 text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {t("player.sourceN", { n: index + 1 })}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const EPISODE_BUTTON = "h-8 rounded px-2 text-caption text-current hover:bg-white/10 hover:text-white";

export function PlayerArea({
  player, unavailable, episode, initialNotice, options, sources, providers,
  nextAiring, previousHref, nextHref, suppressAutoplay = false,
}: Props) {
  const [values, setValues] = useState<Record<ToggleKey, boolean>>({
    autoplay: options.autoplay,
    autoplayNext: options.autoplayNext,
    autoSkip: options.autoSkip,
  });
  const [, start] = useTransition();
  const advanceRef = useRef<(() => void) | null>(null);
  const sourceRow = useRef<HTMLDivElement>(null);
  const selectSourceRef = useRef<((key: string) => void) | null>(null);
  const [changedSources, setChangedSources] = useState<SourceLink[]>();
  const activeSources = changedSources ?? sources;
  const [optionNotice, setOptionNotice] = useState<{ message: string }>();
  const { t, f } = useI18n();
  const toggle = (key: ToggleKey, value: boolean) => {
    setValues((v) => ({ ...v, [key]: value }));
    start(async () => {
      try {
        const { queued } = await setPlayerOptionAction(key, value);
        if (queued) setOptionNotice({ message: t("player.writeQueued") });
      } catch {
        setOptionNotice({ message: t("player.settingFailed") });
      }
    });
  };
  const changeServer = async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    const row = sourceRow.current;
    (row?.querySelector<HTMLAnchorElement>("a:not([aria-current])") ?? row)?.focus();
  };
  const updateSources = useCallback((playback: ResolvedPlayback) => {
    const url = new URL(window.location.href);
    const choices = providers.flatMap((entry) => {
      if (entry.key !== playback.provider || !playback.sources.length) {
        return [{ ...entry, current: entry.key === playback.sourceKey }];
      }
      return playback.sources.map(({ key, label }) => {
        const href = new URL(entry.href, window.location.origin);
        href.searchParams.set("source", key);
        return { key, label, href: href.pathname + href.search, current: key === playback.sourceKey };
      });
    });
    setChangedSources(choices);
    if (playback.sourceKey) {
      url.searchParams.set("source", playback.sourceKey);
      window.history.replaceState(null, "", url);
    }
  }, [providers]);

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-line bg-neutral-950 shadow-card">
        {player ? <Player {...player} advanceRef={advanceRef} initialNotice={initialNotice} optionNotice={optionNotice}
          onChangeServer={activeSources.length > 1 ? changeServer : undefined}
          onSourceResolved={updateSources} selectSourceRef={selectSourceRef}
          serverNumber={activeSources.findIndex((source) => source.current) + 1}
          options={{ ...options, ...values, autoplay: values.autoplay && !suppressAutoplay }} /> : unavailable}
        <div
          className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/10 px-2 py-1 text-neutral-300"
          data-testid="player-options"
        >
          <div className="flex flex-wrap items-center gap-0.5 border-r border-white/15 pr-2" role="group" aria-label={t("player.options")}>
            {TOGGLES.map((o) => (
              <Button key={o.key} variant="ghost" className={cn(EPISODE_BUTTON, values[o.key] && "text-white", !values[o.key] && "text-neutral-400")} title={t(o.hint)} aria-pressed={values[o.key]} onClick={() => toggle(o.key, !values[o.key])}>
                <o.icon aria-hidden className="size-3.5" />
                {t(o.label)}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("player.episodeNavigation")}>
            {([
              { href: previousHref, label: "player.previous", Icon: SkipBack },
              { href: nextHref, label: "player.next", Icon: SkipForward },
            ] as const).map(({ href, label, Icon }) => (
              href ? (
                <Button key={label} asChild variant="ghost" className={EPISODE_BUTTON}>
                  <Link
                    href={href}
                    onNavigate={label === "player.next" ? (event) => {
                      if (!advanceRef.current) return;
                      event.preventDefault();
                      advanceRef.current();
                    } : undefined}
                  >
                    <Icon aria-hidden className="size-3.5" /> {t(label)}
                  </Link>
                </Button>
              ) : (
                <Button key={label} type="button" disabled variant="ghost" className={EPISODE_BUTTON}>
                  <Icon aria-hidden className="size-3.5" /> {t(label)}
                </Button>
              )
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
            {nextAiring && (
              <p className="flex flex-wrap items-baseline gap-x-1.5" data-testid="next-episode">
                <span className="text-caption text-neutral-400">{t("player.nextEpisode")}</span>
                <span aria-hidden className="text-caption text-neutral-400">·</span>
                <time dateTime={nextAiring.airingAt} className="text-caption font-semibold text-white" suppressHydrationWarning>
                  {t("player.nextAiring", { n: nextAiring.episode, date: f.slashDateTime(nextAiring.airingAt) })}
                </time>
              </p>
            )}
          </div>
        </div>
      </div>
      {(player || activeSources.length > 0) && <SourceList sources={activeSources} episode={episode} rowRef={sourceRow}
        select={player ? (key) => selectSourceRef.current?.(key) : undefined} />}
    </div>
  );
}
