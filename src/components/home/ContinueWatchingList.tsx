"use client";

import { Compass, Play, X } from "lucide-react";
import { T, useI18n } from "@/components/i18n/I18nProvider";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { hideContinueWatchingAction } from "@/app/_actions";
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

/** Una card: il progresso con il banner AniList, se c'è. */
export type ContinueCard = ProgressEntry & { bannerUrl: string | null };

const ART_SIZES = "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw";
/**
 * Il banner (circa 19:4) in una card 16:9 con `object-cover` viene mostrato
 * largo circa 2,7 volte la card: `sizes` lo dice a next/image, altrimenti
 * scaricherebbe una versione larga quanto la card e la ingrandirebbe (sgranata).
 */
const BANNER_SIZES = "(min-width: 1024px) 67vw, (min-width: 640px) 89vw, 134vw";

/**
 * Immagine della card 16:9: il `bannerImage` (orizzontale) che riempie la
 * card; senza banner la copertina grande intera (`object-contain`) sopra
 * la stessa copertina sfocata e scurita, piccola perché tanto è sfocata.
 * Mai le miniature degli episodi.
 */
function CardArt({ item }: { item: ContinueCard }) {
  if (item.bannerUrl) return <ArtImage src={item.bannerUrl} alt={item.title} sizes={BANNER_SIZES} />;
  return (
    <>
      {item.coverUrl && (
        <span aria-hidden className="absolute inset-0">
          <ArtImage src={item.coverUrl} sizes="96px" className="scale-110 blur-xl brightness-50" />
        </span>
      )}
      <ArtImage src={item.coverUrl} alt={item.title} sizes={ART_SIZES} className="bg-transparent object-contain" />
    </>
  );
}

/**
 * "Continua a guardare" (task 006, aspetto task 007): card 16:9 su almeno due
 * righe (4 colonne su desktop), badge episodio, tempo che manca, barra di
 * avanzamento; al passaggio il play bianco al centro.
 * Task 009: X in alto a destra (al passaggio; sempre visibile sui dispositivi
 * touch) per togliere il titolo solo da questa sezione.
 */
export function ContinueWatchingList({ items: all }: { items: ContinueCard[] }) {
  const { t } = useI18n();
  const [, start] = useTransition();
  const [removed, remove] = useOptimistic<number[], number>([], (ids, id) => [...ids, id]);
  const items = all.filter((e) => !removed.includes(e.anilistId));
  const hide = (anilistId: number) =>
    start(async () => {
      remove(anilistId);
      await hideContinueWatchingAction(anilistId);
    });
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
          <div key={e.mediaId} data-testid="continue-item" className="group relative min-w-0">
            <Link href={watchHref(e.anilistId, e.episodeNumber)} className="flex min-w-0 flex-col gap-2.5 rounded-md">
              <div className="relative aspect-video overflow-hidden rounded-md shadow-card">
                <CardArt item={e} />
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-b from-transparent to-scrim" />
                <span className="glass absolute top-2.5 left-2.5 inline-flex h-5.5 items-center rounded-full px-2 text-mini leading-none font-bold tabular-nums">
                  {t("continue.badge", { n: e.episodeNumber })}
                </span>
                {left !== null && (
                  <span className="absolute right-2.5 bottom-3.5 text-mini leading-none font-semibold text-ink">{t("continue.left", { time: formatSeconds(left) })}</span>
                )}
                <span
                  aria-hidden
                  className="absolute top-1/2 left-1/2 flex size-11.5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-on-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-has-focus-visible:opacity-100"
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
            {/* Fuori dal link (niente pulsanti dentro un link), sopra l'angolo della copertina. */}
            <button
              type="button"
              onClick={() => hide(e.anilistId)}
              aria-label={t("continue.remove", { title: e.title })}
              title={t("continue.removeHint")}
              data-testid="continue-remove"
              className="glass absolute top-2 right-2 grid size-8 cursor-pointer place-items-center rounded-full border border-line-strong text-ink opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-300 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
