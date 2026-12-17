"use client";

import { ChevronLeft, ChevronRight, Info, Play } from "lucide-react";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n/I18nProvider";
import { CONTAINER } from "@/components/layout/container";
import { ScoreBadge } from "@/components/media/ScoreBadge";
import { Button } from "@/components/ui/button";
import { AddToListMenu } from "@/components/watchlist/AddToListMenu";
import { animeHref, watchHref } from "@/lib/links";
import type { WatchlistState } from "@/lib/watchlist-states";
import { HERO_BLEED } from "./HeroFrame";

export type HeroSlide = {
  anilistId: number;
  mediaId: number;
  title: string;
  format: string | null;
  year: number | null;
  score: number | null;
  episodes: number | null;
  genres: string[];
  synopsis: string;
  /** Banner AniList (circa 1900×400) e copertina grande (circa 460×650), task 009. */
  bannerUrl: string | null;
  coverUrl: string | null;
  /** Episodio da cui partire e se è una ripresa. */
  episode: number;
  resume: boolean;
  state: WatchlistState | null;
};

/** Qualità delle immagini dell'hero (task 009; ammessa in next.config). */
const HERO_QUALITY = 85;
/** Dimensioni native tipiche di AniList: servono a next/image per i srcset. */
const BANNER = { width: 1900, height: 400 };
const COVER = { width: 460, height: 650 };

/**
 * Immagine di una slide (task 009), sempre a risoluzione nativa o quasi:
 * - con il banner, da 640px in su il banner a tutta larghezza nel suo formato
 *   (circa 19:4, sfuma in basso) invece di stirarlo a tutta l'altezza;
 *   sotto i 640px la copertina grande, ritagliata in alto (art direction con
 *   `<picture>`);
 * - senza banner: su mobile la copertina a tutto schermo, su desktop la
 *   copertina come poster nitido a destra;
 * - dietro, la stessa immagine piccola e sfocata riempie il resto della cornice.
 * La prima slide si carica subito e con priorità alta.
 */
function HeroArt({ slide, first }: { slide: HeroSlide; first: boolean }) {
  const back = slide.bannerUrl ?? slide.coverUrl;
  if (!back) return <div className="size-full bg-surface-100" />;
  const common = {
    alt: "",
    quality: HERO_QUALITY,
    loading: first ? "eager" : "lazy",
    fetchPriority: first ? "high" : "low",
  } as const;
  const cover = slide.coverUrl
    ? getImageProps({ ...common, src: slide.coverUrl, ...COVER, sizes: slide.bannerUrl ? "100vw" : "(min-width: 1024px) 380px, 100vw" }).props
    : null;
  const banner = slide.bannerUrl ? getImageProps({ ...common, src: slide.bannerUrl, ...BANNER, sizes: "100vw" }).props : null;
  return (
    <>
      {/* Sfondo: piccolo e sfocato, l'ingrandimento non si vede. */}
      <Image src={back} alt="" fill sizes="256px" loading={common.loading} className="scale-110 object-cover opacity-60 blur-2xl" />
      {banner ? (
        <picture>
          <source media="(min-width: 640px)" srcSet={banner.srcSet} sizes={banner.sizes} />
          <img
            {...(cover ?? banner)}
            alt=""
            className="absolute inset-0 size-full object-cover object-[center_22%] sm:bottom-auto sm:h-auto sm:min-h-[55%] sm:aspect-[19/4] sm:object-[center_30%] sm:[mask-image:linear-gradient(to_bottom,black_65%,transparent)]"
          />
        </picture>
      ) : cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- stesse props di next/image, posizione diversa per breakpoint
        <img
          {...cover}
          alt=""
          className="absolute inset-0 size-full object-cover object-[center_22%] sm:hidden lg:inset-auto lg:top-[calc(var(--spacing-header)+3.5rem)] lg:right-[max(1.5rem,calc(50vw-38rem))] lg:block lg:h-[58%] lg:w-auto lg:aspect-[23/32] lg:rounded-lg lg:border lg:border-line-strong lg:shadow-pop"
        />
      ) : null}
    </>
  );
}

/** Scorrimento automatico ogni 8 s; si ferma con il puntatore o il focus sopra e con prefers-reduced-motion. */
const AUTOPLAY_MS = 8_000;

function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduce(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduce;
}

/**
 * Hero della home (task 006, aspetto task 007): banner a tutta larghezza sotto
 * l'header, contenuto in basso a sinistra (titolo, generi, dati, sinossi,
 * Play / Info / lista e box episodio), frecce e indicatori in basso a destra.
 * Cambio slide in dissolvenza di 400 ms.
 */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // Banner da caricare (task 008): quelli già mostrati e il successivo, non tutti e 8 insieme.
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([0]));
  if (!shown.has(index)) setShown(new Set(shown).add(index));
  const reduceMotion = usePrefersReducedMotion();
  const { t, tn, code } = useI18n();
  const count = slides.length;
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (paused || reduceMotion || count < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [paused, reduceMotion, count]);

  if (count === 0) {
    return (
      <div className={cn(HERO_BLEED, "flex items-center justify-center bg-surface-100 pt-header")} data-testid="hero">
        <p className="text-ink-muted">{t("hero.empty")}</p>
      </div>
    );
  }
  const s = slides[index];
  const meta = [code("format", s.format), s.year ? String(s.year) : null].filter((v) => v && v !== "—");

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={t("hero.label")}
      data-testid="hero"
      className={HERO_BLEED}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {/*
        Immagini in dissolvenza: solo quella attiva è visibile. La prima ha la
        priorità (subito, fetchpriority alta); le altre si caricano quando
        servono: slide già mostrate e la prossima.
      */}
      {slides.map((slide, i) => (
        <div
          key={slide.anilistId}
          aria-hidden
          className={cn("absolute inset-0 -z-20 transition-opacity duration-400 ease-out", i === index ? "opacity-100" : "opacity-0")}
        >
          {shown.has(i) || i === (index + 1) % count ? (
            <HeroArt slide={slide} first={i === 0} />
          ) : (
            <div className="size-full bg-surface-100" />
          )}
        </div>
      ))}
      <div aria-hidden className="hero-shade absolute inset-0 -z-10" />

      <div className={cn(CONTAINER, "relative flex h-full items-end pb-24 lg:pb-28")}>
        <div
          key={s.anilistId}
          role="group"
          aria-roledescription="slide"
          aria-label={t("hero.slide", { n: index + 1, count, title: s.title })}
          data-testid="hero-slide"
          className="flex max-w-[640px] animate-in flex-col gap-3 duration-400 fade-in-0 slide-in-from-bottom-2"
        >
          <h2
            className="line-clamp-3 max-w-[580px] text-[30px] leading-[34px] font-extrabold tracking-[-0.03em] sm:text-[40px] sm:leading-[44px] lg:text-display-xl"
            data-testid="hero-title"
          >
            {s.title}
          </h2>
          {s.genres.length > 0 && <p className="-mt-0.5 text-body-sm text-ink-muted">{s.genres.slice(0, 4).join(" · ")}</p>}
          <p className="flex flex-wrap items-center gap-2 text-body-sm font-semibold tabular-nums">
            {meta.map((m) => (
              <span key={m} className="after:ml-2 after:text-ink-subtle after:content-['·']">
                {m}
              </span>
            ))}
            <ScoreBadge score={s.score} />
            {s.episodes ? <span className="before:mr-2 before:text-ink-subtle before:content-['·']">{tn("hero.episodes", s.episodes)}</span> : null}
            <span className="inline-flex items-center gap-1.5 text-success before:mr-0.5 before:text-ink-subtle before:content-['·']">
              <span aria-hidden className="size-1.5 rounded-full bg-success" />
              {t("media.airing")}
            </span>
          </p>
          {s.synopsis && <p className="line-clamp-3 max-w-[620px] text-[17px] leading-[26px] text-ink-muted sm:line-clamp-2">{s.synopsis}</p>}
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <Button asChild variant="primary" className="h-[46px] w-full rounded-sm px-5 text-[15px] sm:w-auto">
              <Link href={watchHref(s.anilistId, s.episode)}>
                <Play aria-hidden className="fill-current" /> Play
              </Link>
            </Button>
            <Button asChild variant="secondary" className="h-[46px] rounded-sm px-5 text-[15px]">
              <Link href={animeHref(s.anilistId)}>
                <Info aria-hidden /> Info
              </Link>
            </Button>
            <AddToListMenu key={s.mediaId} mediaId={s.mediaId} state={s.state} variant="hero" />
            <Link
              href={watchHref(s.anilistId, s.episode)}
              data-testid="hero-episode"
              className="ml-1 inline-flex items-center gap-2 rounded-sm px-1 text-body-sm font-semibold text-ink-muted transition-colors duration-150 hover:text-ink"
            >
              <span aria-hidden className={cn("size-1.5 rounded-full", s.resume ? "bg-brand" : "bg-ink-subtle")} />
              {t(s.resume ? "hero.resume" : "hero.start", { n: s.episode })}
            </Link>
          </div>
        </div>
      </div>

      {count > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-8 lg:bottom-28">
          <div className={cn(CONTAINER, "flex flex-col items-center gap-6 sm:items-end")}>
            <div className="pointer-events-auto hidden gap-3 sm:flex">
              <Button variant="secondary" size="icon-lg" aria-label={t("hero.prev")} onClick={() => go(index - 1)}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button variant="secondary" size="icon-lg" aria-label={t("hero.next")} onClick={() => go(index + 1)}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <div className="pointer-events-auto flex items-center gap-[7px]" role="group" aria-label={t("hero.indicators")}>
              {slides.map((slide, i) => (
                <button
                  key={slide.anilistId}
                  type="button"
                  aria-label={t("hero.goTo", { n: i + 1, title: slide.title })}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => go(i)}
                  className={cn(
                    "h-1.5 cursor-pointer rounded-full transition-[width,background-color] duration-200",
                    i === index ? "w-7 bg-ink" : "w-1.5 bg-ink-subtle hover:bg-ink-muted",
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
