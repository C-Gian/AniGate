"use client";

import { ChevronLeft, ChevronRight, Info, Play } from "lucide-react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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
  /** Banner AniList (circa 1900×400; task 011: largo almeno 1500 px) e copertina grande (circa 460×650), task 009. */
  bannerUrl: string | null;
  coverUrl: string | null;
  /** Episodio da cui parte Play. */
  episode: number;
  state: WatchlistState | null;
  /** Titolo solo su AniGate (senza ID TMDB): niente "On hold" (task 014). */
  extraOnly: boolean;
};

/** Qualità delle immagini dell'hero (task 009; ammessa in next.config). */
const HERO_QUALITY = 85;
/** Dimensioni native tipiche di AniList: servono a next/image per i srcset. */
const BANNER = { width: 1900, height: 400 };
const COVER = { width: 460, height: 650 };

/**
 * Immagine di una slide. Task 011: l'immagine riempie sempre tutta l'hero
 * (`object-fit: cover`), senza sfondi sfocati. Da 640 px in su il banner
 * (nel carousel arrivano solo titoli con un banner largo almeno 1500 px),
 * centrato; sotto i 640 px la copertina grande, ritagliata in alto (art
 * direction con `<picture>`). Le sfumature scure per il testo sono sopra
 * (`hero-shade`). La prima slide si carica subito e con priorità alta.
 */
function HeroArt({ slide, first }: { slide: HeroSlide; first: boolean }) {
  if (!slide.bannerUrl) return <div className="size-full bg-surface-100" />;
  const common = {
    alt: "",
    quality: HERO_QUALITY,
    loading: first ? "eager" : "lazy",
    fetchPriority: first ? "high" : "low",
  } as const;
  const banner = getImageProps({ ...common, src: slide.bannerUrl, ...BANNER, sizes: "100vw" }).props;
  const cover = slide.coverUrl ? getImageProps({ ...common, src: slide.coverUrl, ...COVER, sizes: "100vw" }).props : null;
  return (
    <picture>
      <source media="(min-width: 640px)" srcSet={banner.srcSet} sizes={banner.sizes} />
      <img {...(cover ?? banner)} alt="" className="absolute inset-0 size-full object-cover object-[center_22%] sm:object-center" />
    </picture>
  );
}

/**
 * Su telefono (task 012) l'immagine è una fascia corta in alto e il testo sta
 * sotto: queste classi limitano immagini e sfumature alla fascia; da 640 px
 * in su riempiono tutta l'hero.
 */
const ART_BOX = "absolute inset-x-0 top-0 h-88 sm:bottom-0 sm:h-auto";
/** Scorrimento orizzontale minimo (px) per cambiare slide con lo swipe. */
const SWIPE_PX = 48;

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
 * Play / Info / lista; task 009: niente etichetta "Inizia/Riprendi episodio N"),
 * frecce e indicatori in basso a destra.
 * Cambio slide in dissolvenza di 400 ms. Task 012: su telefono immagine
 * corta in alto, testo sotto, pulsanti grandi su una riga, niente frecce
 * (swipe a sinistra / destra) e indicatori con area di tocco di 40 px.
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
  // Swipe (task 012): su telefono le frecce sono nascoste.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t0 = e.touches[0];
    touch.current = t0 ? { x: t0.clientX, y: t0.clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    const t1 = e.changedTouches[0];
    touch.current = null;
    if (!start || !t1) return;
    const dx = t1.clientX - start.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(t1.clientY - start.y)) return;
    go(dx < 0 ? index + 1 : index - 1);
  };

  useEffect(() => {
    if (paused || reduceMotion || count < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [paused, reduceMotion, count]);

  if (count === 0) {
    return (
      <div className={cn(HERO_BLEED, "flex items-center justify-center bg-surface-100 pt-header max-sm:h-80")} data-testid="hero">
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
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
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
          className={cn(ART_BOX, "-z-20 transition-opacity duration-400 ease-out", i === index ? "opacity-100" : "opacity-0")}
        >
          {shown.has(i) || i === (index + 1) % count ? (
            <HeroArt slide={slide} first={i === 0} />
          ) : (
            <div className="size-full bg-surface-100" />
          )}
        </div>
      ))}
      <div aria-hidden className={cn(ART_BOX, "hero-shade -z-10")} />

      <div className={cn(CONTAINER, "relative flex pt-76 pb-24 sm:h-full sm:items-end sm:pt-0 sm:pb-24 lg:pb-28")}>
        <div
          key={s.anilistId}
          role="group"
          aria-roledescription="slide"
          aria-label={t("hero.slide", { n: index + 1, count, title: s.title })}
          data-testid="hero-slide"
          className="flex w-full max-w-160 animate-in flex-col gap-3 duration-400 fade-in-0 slide-in-from-bottom-2"
        >
          <h2
            className="line-clamp-3 max-w-145 text-display-md tracking-[-0.03em] sm:text-display-lg lg:text-display-xl"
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
          {s.synopsis && <p className="line-clamp-2 max-w-155 text-body text-ink-muted sm:text-lead">{s.synopsis}</p>}
          <div className="mt-2.5 flex items-center gap-2.5">
            <Button asChild variant="primary" className="h-11.5 flex-1 rounded-sm px-5 text-ui sm:flex-none">
              <Link href={watchHref(s.anilistId, s.episode)}>
                <Play aria-hidden className="fill-current" /> {t("hero.play")}
              </Link>
            </Button>
            <Button asChild variant="secondary" className="h-11.5 flex-1 rounded-sm px-5 text-ui sm:flex-none">
              <Link href={`${animeHref(s.anilistId)}?info=1`} data-testid="hero-info">
                <Info aria-hidden /> {t("hero.info")}
              </Link>
            </Button>
            <AddToListMenu key={s.mediaId} mediaId={s.mediaId} state={s.state} extraOnly={s.extraOnly} variant="hero" />
          </div>
        </div>
      </div>

      {count > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-12 sm:bottom-8 lg:bottom-28">
          <div className={cn(CONTAINER, "flex flex-col items-center gap-6 sm:items-end")}>
            <div className="pointer-events-auto hidden gap-3 sm:flex">
              <Button variant="secondary" size="icon-lg" aria-label={t("hero.prev")} onClick={() => go(index - 1)}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button variant="secondary" size="icon-lg" aria-label={t("hero.next")} onClick={() => go(index + 1)}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <div className="pointer-events-auto flex items-center sm:gap-1" role="group" aria-label={t("hero.indicators")}>
              {slides.map((slide, i) => (
                <button
                  key={slide.anilistId}
                  type="button"
                  aria-label={t("hero.goTo", { n: i + 1, title: slide.title })}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => go(i)}
                  className="group/dot flex h-10 min-w-10 cursor-pointer items-center justify-center sm:h-6 sm:min-w-0"
                >
                  {/* Barretta visibile piccola, area di tocco di 40 px su telefono (task 012). */}
                  <span
                    aria-hidden
                    className={cn(
                      "h-1.5 rounded-full transition-[width,background-color] duration-200",
                      i === index ? "w-7 bg-ink" : "w-1.5 bg-ink-subtle group-hover/dot:bg-ink-muted",
                    )}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
