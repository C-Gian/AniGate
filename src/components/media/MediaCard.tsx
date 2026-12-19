"use client";

import { Play } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { airedEpisodeCount } from "@/lib/airing";
import { PreviewCard } from "@/components/media/PreviewCard";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { MediaCardData } from "@/server/anilist/types";
import { animeHref, watchHref } from "@/lib/links";
import { ArtImage } from "./CoverImage";
import { ScoreBadge } from "./ScoreBadge";

/** `sizes` delle copertine nelle griglie (colonne secondo la larghezza, task 012; 3 su mobile). */
export const POSTER_SIZES = "(min-width: 2400px) 340px, (min-width: 640px) 240px, 33vw";

/**
 * Card di un anime, il poster 2:3 del design (task 006, aspetto task 007):
 * copertina con punteggio in alto e numero episodi in basso, titolo (pallino
 * verde se in corso), tipo e anno; link alla scheda. Al passaggio si alza di
 * 3px e mostra il play. `badge` (es. "Presto") al posto del punteggio,
 * `note` (es. relazione) sotto. `align="left"` per la griglia della ricerca.
 */
export function MediaCard({
  media,
  note,
  badge,
  episode,
  highlighted = false,
  align = "center",
  sizes = POSTER_SIZES,
}: {
  media: MediaCardData;
  note?: string;
  badge?: string;
  episode?: number;
  highlighted?: boolean;
  align?: "center" | "left";
  sizes?: string;
}) {
  const { t, code } = useI18n();
  const airing = media.status === "RELEASING";
  const episodes = airedEpisodeCount(media.status, media.nextEpisode?.episode ?? null) ?? media.episodes;
  const sub = [code("format", media.format), media.seasonYear].filter((v) => v && v !== "—").join(" · ");
  return (
    <PreviewCard media={media}>
      <Link
        href={episode === undefined ? animeHref(media.anilistId) : watchHref(media.anilistId, episode)}
        data-testid="media-card"
        aria-current={highlighted ? "true" : undefined}
        className="group relative flex min-w-0 flex-col gap-2.5 rounded-md"
      >
        <div
          className={cn(
            "relative aspect-[2/3] overflow-hidden rounded-md shadow-card transition-transform duration-200 ease-out group-hover:-translate-y-[3px]",
            highlighted && "ring-2 ring-brand ring-offset-2 ring-offset-background",
          )}
        >
          <ArtImage src={media.coverUrl} alt={media.title} sizes={sizes} />
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-[42%] bg-linear-to-b from-transparent to-scrim" />
          <div className="absolute inset-x-2 top-2 flex justify-between gap-1">
            {badge ? (
              <span data-testid="card-badge" className="glass inline-flex h-5.5 items-center gap-1.5 rounded-full px-2 text-mini leading-none font-bold text-ink">
                <span aria-hidden className="size-1.5 rounded-full bg-danger" />
                {badge}
              </span>
            ) : (
              <ScoreBadge score={media.score} variant="glass" />
            )}
          </div>
          {episode !== undefined || episodes ? (
            <span className="glass absolute bottom-2 left-2 inline-flex h-5 items-center gap-1 rounded-xs px-1.5 text-mini leading-none font-bold text-ink tabular-nums">
              <span data-testid="episodes-count">{episode === undefined ? t("media.episodesShort", { n: episodes ?? 0 }) : t("common.episodeN", { n: episode })}</span>
            </span>
          ) : null}
          <span
            aria-hidden
            className="glass absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            <Play className="size-5 fill-current" />
          </span>
        </div>
        <div className={cn("min-w-0 space-y-0.5", align === "center" ? "px-1 text-center" : "text-left")}>
          <p className={cn("font-semibold text-ink", align === "center" ? "line-clamp-2 text-body-sm" : "truncate text-body")}>
            {airing && <span aria-hidden title={t("media.airing")} className="mr-1.5 mb-0.5 inline-block size-1.5 rounded-full bg-success align-middle" />}
            {media.title}
            {airing && <span className="sr-only"> ({t("media.airing")})</span>}
          </p>
          {sub && <p className="text-caption text-ink-subtle">{sub}</p>}
          {note && <p className="text-caption text-ink-muted">{note}</p>}
        </div>
      </Link>
    </PreviewCard>
  );
}
