"use client";

import { ChevronLeft, ChevronRight, Info, Play } from "lucide-react";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n/I18nProvider";
import { CONTAINER } from "@/components/layout/container";
import { ScoreBadge } from "@/components/media/ScoreBadge";
import { Button } from "@/components/ui/button";
import { animeHref, watchHref } from "@/lib/links";
import type { HeroFanart, ImageSize } from "@/server/banner";
import { HERO_BLEED } from "./HeroFrame";

export type HeroSlide = {
  anilistId: number;
  title: string;
  status: string | null;
  format: string | null;
  year: number | null;
  score: number | null;
  episodes: number | null;
  genres: string[];
  synopsis: string;
  /** Banner AniList (circa 1900×400; task 011: largo almeno 1500 px) e copertina grande (circa 460×650), task 009. */
  bannerUrl: string | null;
  bannerSize: ImageSize;
  fanart: HeroFanart | null;
  logo: string | null;
  coverUrl: string | null;
  /** Episodio da cui parte Play. */
  episode: number;
};

const BANNER_QUALITY = 95;
const COVER_QUALITY = 85;
const COVER = { width: 460, height: 650 };
const DESKTOP_MEDIA = "(min-width: 640px)";

/**
 * Immagine di una slide. Task 011: l'immagine riempie sempre tutta l'hero
 * (`object-fit: cover`), senza sfondi sfocati. Da 640 px in su usa la fanart HD
 * o il banner AniList, centrati. Sotto i 640 px usa la copertina grande (art
 * direction con `<picture>`). Le sfumature scure per il testo sono sopra
 * (`hero-shade`). La prima slide si carica subito e con priorità alta.
 */
function HeroArt({ slide, first, fanart, onFanartError }: {
  slide: HeroSlide; first: boolean; fanart: HeroFanart | null; onFanartError: (url: string) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const recover = useCallback(() => {
    if (fanart && window.matchMedia(DESKTOP_MEDIA).matches) onFanartError(fanart.url);
  }, [fanart, onFanartError]);
  // La richiesta della prima immagine può finire prima che React agganci onError.
  useEffect(() => {
    const element = image.current;
    if (element?.complete && !element.naturalWidth) recover();
  }, [recover]);
  if (!slide.bannerUrl) return <div className="size-full bg-surface-100" />;
  const { url, width, height } = fanart ?? { url: slide.bannerUrl, ...slide.bannerSize };
  const ratio = width / height;
  // Con cover il banner deve riempire l'altezza di HeroFrame prima di essere ritagliato.
  const bannerSizes = `max(100vw, clamp(${Math.ceil(610 * ratio)}px, ${42 * ratio}vw, ${Math.ceil(940 * ratio)}px))`;
  const common = {
    alt: "",
    loading: first ? "eager" : "lazy",
    fetchPriority: first ? "high" : "low",
  } as const;
  const banner = getImageProps({
    ...common, src: url, width, height, sizes: bannerSizes, quality: BANNER_QUALITY,
  }).props;
  const mobile = slide.coverUrl
    ? getImageProps({ ...common, src: slide.coverUrl, ...COVER, sizes: "100vw", quality: COVER_QUALITY }).props
    : getImageProps({
      ...common, src: slide.bannerUrl, ...slide.bannerSize, quality: COVER_QUALITY,
      sizes: `max(100vw, ${Math.ceil(544 * slide.bannerSize.width / slide.bannerSize.height)}px)`,
    }).props;
  return (
    <picture>
      <source media={DESKTOP_MEDIA} srcSet={banner.srcSet} sizes={banner.sizes} />
      <img {...mobile} ref={image} alt="" className="absolute inset-0 size-full object-cover object-[center_22%] sm:object-center"
        onError={recover}
      />
    </picture>
  );
}

const ART_BOX = "absolute inset-0";
const META_PILL = "inline-flex min-h-6 items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 text-caption font-semibold text-neutral-200";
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

/** Hero a tutta larghezza con swipe, frecce e indicatori. */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const [position, setIndex] = useState(0);
  const count = slides.length;
  const index = count ? position % count : 0;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [failedArtwork, setFailedArtwork] = useState<ReadonlySet<string>>(() => new Set());
  const markFailed = useCallback((url: string) => {
    setFailedArtwork((previous) => previous.has(url) ? previous : new Set(previous).add(url));
  }, []);
  const fanartFor = (slide: HeroSlide) => slide.fanart && !failedArtwork.has(slide.fanart.url) ? slide.fanart : null;
  const paused = hovered || focused;
  // Banner da caricare (task 008): quelli già mostrati e il successivo, non tutti e 8 insieme.
  const [shown, setShown] = useState<ReadonlySet<number>>(() => new Set([0]));
  if (!shown.has(index)) setShown(new Set(shown).add(index));
  const reduceMotion = usePrefersReducedMotion();
  const { t, tn, code } = useI18n();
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
  const activeFanart = fanartFor(s);
  const activeLogo = s.logo && !failedArtwork.has(s.logo) ? s.logo : null;
  const meta = [code("format", s.format), s.year ? String(s.year) : null].filter((v) => v && v !== "—");

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={t("hero.label")}
      data-testid="hero"
      className={HERO_BLEED}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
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
            <HeroArt slide={slide} first={i === 0} fanart={fanartFor(slide)} onFanartError={markFailed} />
          ) : (
            <div className="size-full bg-surface-100" />
          )}
        </div>
      ))}
      <div aria-hidden className={cn(ART_BOX, "hero-shade -z-10")} />

      <div className={cn(CONTAINER, "relative flex h-full items-start pt-40 sm:pt-[max(9rem,11vw)]")}>
        <div
          key={s.anilistId}
          role="group"
          aria-roledescription="slide"
          aria-label={t("hero.slide", { n: index + 1, count, title: s.title })}
          data-testid="hero-slide"
          className="flex w-full max-w-[48rem] animate-in flex-col gap-4 text-white duration-400 fade-in-0 slide-in-from-bottom-2 sm:gap-6"
        >
          <h2
            className={cn("w-full", !activeLogo && "line-clamp-2 text-display-md font-extrabold tracking-[-0.035em] sm:text-display-lg lg:text-display-xl")}
            data-testid="hero-title"
          >
            {activeLogo ? (
              <>
                <span className="sr-only">{s.title}</span>
                <span className="relative block h-20 w-full max-w-[min(76vw,20rem)] sm:h-28 sm:max-w-md lg:h-32 lg:max-w-lg">
                  <Image src={activeLogo} alt="" fill sizes="(min-width: 1024px) 32rem, (min-width: 640px) 28rem, 76vw"
                    className="object-contain object-left drop-shadow-lg" data-testid="hero-logo" onError={() => markFailed(activeLogo)}
                  />
                </span>
              </>
            ) : s.title}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 tabular-nums">
            <div className="flex flex-wrap items-center gap-1.5">
              <ScoreBadge score={s.score} className={META_PILL} />
              {s.status && (
                <span className={cn(META_PILL, s.status === "RELEASING" && "border-emerald-400/40 bg-emerald-950/85 text-emerald-200")}>
                  {s.status === "RELEASING" && <span aria-hidden className="size-1.5 rounded-full bg-emerald-300" />}
                  {code("status", s.status)}
                </span>
              )}
              {meta.map((m) => (
                <span key={m} className={META_PILL}>{m}</span>
              ))}
              {s.episodes !== null && <span className={META_PILL}>{tn("hero.episodes", s.episodes)}</span>}
            </div>
            {s.genres.length > 0 && (
              <ul className="flex flex-wrap items-center gap-1.5 border-l border-white/25 pl-3">
                {s.genres.slice(0, 3).map((genre) => <li key={genre} className="rounded-full bg-neutral-700/80 px-2.5 py-0.5 text-caption font-semibold text-white">{genre}</li>)}
              </ul>
            )}
          </div>
          {s.synopsis && <p className="line-clamp-2 max-w-[720px] text-body-sm text-neutral-200 sm:line-clamp-3 sm:text-lead">{s.synopsis}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2.5 sm:mt-4 sm:gap-3">
            <Button asChild variant="secondary" className="h-10 rounded-full border-white bg-white px-4 text-neutral-950 hover:bg-neutral-200 sm:h-13 sm:px-7 sm:text-ui">
              <Link href={watchHref(s.anilistId, s.episode)} data-testid="hero-watch">
                <Play aria-hidden className="fill-current" /> {t("hero.play")}
              </Link>
            </Button>
            <Button asChild variant="secondary" className="h-10 rounded-full border-white/35 bg-neutral-900/70 px-4 text-white hover:bg-neutral-800 sm:h-13 sm:px-7 sm:text-ui">
              <Link href={animeHref(s.anilistId)} data-testid="hero-info">
                <Info aria-hidden /> {t("hero.info")}
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {(count > 1 || activeFanart || activeLogo) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-12 sm:bottom-8 lg:bottom-28">
          <div className={cn(CONTAINER, "relative flex flex-col items-center gap-6 sm:items-end")}>
            {count > 1 && (
              <>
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
              </>
            )}
            {(activeFanart || activeLogo) && (
              <a href="https://thetvdb.com/" target="_blank" rel="noreferrer"
                className={cn("pointer-events-auto absolute top-full right-gutter mt-1 text-mini text-white/70 hover:underline", !activeLogo && "hidden sm:inline")}>
                TheTVDB
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
