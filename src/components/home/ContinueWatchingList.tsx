"use client";

import { Compass, Play } from "lucide-react";
import { T, useI18n } from "@/components/i18n/I18nProvider";
import Link from "next/link";
import type { ProgressEntry } from "@/server/progress";
import { Button } from "@/components/ui/button";
import { formatSeconds } from "@/lib/labels";
import { watchHref } from "@/lib/links";
import { ArtImage } from "../media/CoverImage";
import { EmptyState } from "../states/StateBlocks";

/** Barra di avanzamento da 4px a filo del bordo inferiore; senza durata nota resta vuota. */
function ProgressBar({ position, duration, label }: { position: number; duration: number | null; label: string }) {
  const pct = duration ? Math.min(100, Math.round((position / duration) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="absolute inset-x-0 bottom-0 h-1 bg-line-strong"
    >
      <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * "Continua a guardare" (task 006, aspetto task 007): card 16:9 su almeno due
 * righe (4 colonne su desktop), badge episodio, tempo che manca, barra di
 * avanzamento; al passaggio il play bianco al centro.
 */
export function ContinueWatchingList({ items }: { items: ProgressEntry[] }) {
  const { t } = useI18n();
  if (items.length === 0) {
    return (
      <EmptyState
        icon={Compass}
        title={<T k="continue.emptyTitle" />}
        text={<T k="continue.emptyText" />}
        action={
          <Button asChild variant="soft" size="sm">
            <Link href="/search">
              <T k="continue.explore" />
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((e) => {
        const left = e.durationSeconds ? Math.max(0, e.durationSeconds - e.positionSeconds) : null;
        return (
          <Link key={e.mediaId} href={watchHref(e.anilistId, e.episodeNumber)} data-testid="continue-item" className="group relative flex min-w-0 flex-col gap-2.5 rounded-md">
            <div className="relative aspect-video overflow-hidden rounded-md shadow-card">
              <ArtImage src={e.coverUrl} alt={e.title} sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" className="object-[center_25%]" />
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-b from-transparent to-scrim" />
              <span className="glass absolute top-2.5 left-2.5 inline-flex h-[22px] items-center rounded-full px-2 text-[11px] leading-none font-bold tabular-nums">
                {t("continue.badge", { n: e.episodeNumber })}
              </span>
              {left !== null && (
                <span className="absolute right-2.5 bottom-3.5 font-mono text-[11px] leading-none font-semibold text-ink">{t("continue.left", { time: formatSeconds(left) })}</span>
              )}
              <span
                aria-hidden
                className="absolute top-1/2 left-1/2 flex size-[46px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-on-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
              >
                <Play className="size-5 fill-current" />
              </span>
              <ProgressBar position={e.positionSeconds} duration={e.durationSeconds} label={t("continue.progress")} />
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{e.title}</p>
              <p className="mt-0.5 truncate text-caption text-ink-muted">
                {t("continue.episode", { n: e.episodeNumber })} · {formatSeconds(e.positionSeconds)}
                {e.durationSeconds ? ` / ${formatSeconds(e.durationSeconds)}` : ""}
              </p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
