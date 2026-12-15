"use client";

import { ChevronLeft, ChevronRight, Info, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScoreBadge } from "@/components/media/ScoreBadge";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { FORMAT_LABELS, label } from "@/lib/labels";
import { animeHref, watchHref } from "@/lib/links";
import type { WatchlistState } from "@/lib/watchlist-states";

export type HeroSlide = {
  anilistId: number;
  mediaId: number;
  title: string;
  format: string | null;
  year: number | null;
  score: number | null;
  episodes: number | null;
  synopsis: string;
  imageUrl: string | null;
  /** Episodio da cui partire e se è una ripresa. */
  episode: number;
  resume: boolean;
  state: WatchlistState | null;
};

/** Scorrimento automatico ogni 7 s; si ferma con il puntatore o il focus sopra. */
const AUTOPLAY_MS = 7_000;

/** Hero della home (task 006): banner, dati, pulsanti, box episodio, frecce e indicatori. */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [paused, count]);

  if (count === 0) return <p className="py-6 text-sm text-muted-foreground">Nessun titolo in evidenza.</p>;
  const s = slides[index];

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="In evidenza"
      data-testid="hero"
      className="relative overflow-hidden rounded-lg border"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={`${index + 1} di ${count}: ${s.title}`}
        data-testid="hero-slide"
        className="relative min-h-80"
      >
        {s.imageUrl && (
          <Image src={s.imageUrl} alt="" fill sizes="(min-width: 1152px) 1152px, 100vw" priority={index === 0} className="object-cover opacity-30" />
        )}
        <div className="relative flex min-h-80 flex-col justify-end gap-3 p-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold" data-testid="hero-title">
              {s.title}
            </h2>
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              <span>{label(FORMAT_LABELS, s.format)}</span>
              {s.year && <span>{s.year}</span>}
              <ScoreBadge score={s.score} />
              {s.episodes ? <span>{s.episodes} ep.</span> : null}
            </p>
            {s.synopsis && <p className="text-sm">{s.synopsis}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild>
                <Link href={watchHref(s.anilistId, s.episode)}>
                  <Play aria-hidden /> Play
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href={animeHref(s.anilistId)}>
                  <Info aria-hidden /> Info
                </Link>
              </Button>
              <AddToListMenu key={s.mediaId} mediaId={s.mediaId} state={s.state} />
            </div>
          </div>
          <Link
            href={watchHref(s.anilistId, s.episode)}
            data-testid="hero-episode"
            className="block shrink-0 rounded-md border bg-background/80 p-3 text-sm hover:bg-accent"
          >
            <span className="font-medium">
              {s.resume ? "Riprendi" : "Inizia"} episodio {s.episode}
            </span>
          </Link>
        </div>
      </div>
      {count > 1 && (
        <>
          <Button variant="secondary" size="icon" aria-label="Precedente" className="absolute top-3 left-3" onClick={() => go(index - 1)}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="secondary" size="icon" aria-label="Successivo" className="absolute top-3 right-3" onClick={() => go(index + 1)}>
            <ChevronRight aria-hidden />
          </Button>
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5" role="group" aria-label="Indicatori">
            {slides.map((slide, i) => (
              <button
                key={slide.anilistId}
                type="button"
                aria-label={`Vai a ${i + 1}: ${slide.title}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                className={`size-2.5 rounded-full border ${i === index ? "bg-foreground" : "bg-muted"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
