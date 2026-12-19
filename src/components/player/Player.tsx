"use client";

import Hls, { type ErrorData } from "hls.js";
import {
  Captions,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Redo2,
  Settings,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { prefetchNextAction, refreshPlaybackAction, saveProgressAction } from "@/app/_actions";
import { Button } from "@/components/ui/button";

/** Pulsanti dei controlli sopra il video (task 007): bianchi su scrim scuro. */
const CTL = "size-8 rounded-full text-white hover:bg-white/15 hover:text-white sm:size-9";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/i18n/I18nProvider";
import { formatSeconds } from "@/lib/labels";
import { markProgressSaved } from "@/lib/progress-saved";
import { cn } from "@/lib/utils";
import type { Preferences } from "@/server/preferences";
import { AppLoader } from "@/components/brand/AppLoader";

export type PlayerSub = { lang: string; label: string; src: string };
/** Una sorgente dell'episodio: link alla stessa pagina con `?source=`. */
export type SourceLink = { label: string; href: string; current: boolean };
export type PlayerOptions = {
  preferredQuality: Preferences["preferredQuality"];
  subtitlesEnabled: boolean;
  autoplay: boolean;
  autoplayNext: boolean;
  autoSkip: boolean;
};

type Props = {
  mediaId: number;
  episode: number;
  src: string;
  subs: PlayerSub[];
  startAt: number;
  options: PlayerOptions;
  /** Secondo dell'opening per Auto skip (salvato o arrivato dalla sync; task 008: non si impara più). */
  openingAt: number | null;
  intro: { start: number; end: number } | null;
  outro: { start: number; end: number } | null;
  nextHref: string | null;
  nextEpisode: number | null;
  advanceRef: RefObject<(() => void) | null>;
};

type Level = { index: number; label: string };

/** Livello per la qualità preferita: il più alto che non supera l'altezza scelta (o il più basso). */
function preferredLevel(levels: { height?: number }[], preferred: PlayerOptions["preferredQuality"]): number {
  if (preferred === "auto") return -1;
  const max = Number(preferred);
  let best = -1;
  let lowest = -1;
  levels.forEach((l, i) => {
    const h = l.height ?? 0;
    if (h > 0 && h <= max && (best < 0 || h > (levels[best].height ?? 0))) best = i;
    if (lowest < 0 || h < (levels[lowest].height ?? 0)) lowest = i;
  });
  return best >= 0 ? best : lowest;
}

const SAVE_EVERY_MS = 5_000;
const PREFETCH_AT = 0.8;
/** Avanzamento massimo (s) tra due `timeupdate` contato come riproduzione: oltre è un salto (task 011). */
const MAX_PLAY_STEP = 3;
const SEEK_STEP = 5;
/** Auto skip: durata dell'opening saltata a partire da `openingAt`. */
const SKIP_OPENING = 85;
/** Task 008: in riproduzione i controlli (e le sorgenti) spariscono dopo 3 s senza mouse né tastiera. */
const HIDE_CONTROLS_MS = 3_000;
const VOLUME_STEP = 0.1;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Player HLS interno (SPEC §3.5–3.7, task 006) con controlli propri: play/pausa,
 * volume, tempo, salti, qualità, velocità, sottotitoli, PiP,
 * schermo intero e scorciatoie da tastiera. I controlli sono visibili in pausa, con il
 * mouse sul video o usando la tastiera; in riproduzione spariscono dopo 3 s.
 * Carica solo path locali /api/proxy.
 */
export function Player({ mediaId, episode, src, subs, startAt, options, openingAt, intro, outro, nextHref, nextEpisode, advanceRef }: Props) {
  const { preferredQuality, autoplay, autoplayNext, autoSkip, subtitlesEnabled } = options;
  const router = useRouter();
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  // Auto play conta solo all'avvio: cambiarlo non deve ricaricare lo stream.
  const autoplayRef = useRef(autoplay);
  useEffect(() => {
    autoplayRef.current = autoplay;
  }, [autoplay]);
  const autoplayNextRef = useRef(autoplayNext);
  useEffect(() => {
    autoplayNextRef.current = autoplayNext;
  }, [autoplayNext]);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();
  const saveFailed = t("player.saveFailed");
  const readPlaybackSetup = useEffectEvent(() => ({ startAt, t }));
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  // Sorgente in caricamento o buffering (task 010: loader al centro del video).
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState<{ start: number; end: number }[]>([]);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [subtitle, setSubtitle] = useState(subtitlesEnabled && subs.length > 0 ? 0 : -1);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [idle, setIdle] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Mouse o tastiera: controlli visibili, e di nuovo nascosti dopo 3 s di inattività. */
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), HIDE_CONTROLS_MS);
  }, []);
  // La riproduzione (anche automatica) avvia il conto alla rovescia dei controlli.
  useEffect(() => {
    clearTimeout(idleTimer.current);
    if (playing) idleTimer.current = setTimeout(() => setIdle(true), HIDE_CONTROLS_MS);
    return () => clearTimeout(idleTimer.current);
  }, [playing]);
  const controlsVisible = !playing || !idle || menuOpen || keyboardFocus;
  const hiddenWhenIdle = controlsVisible ? "opacity-100" : "pointer-events-none opacity-0";
  const changeMenuOpen = (open: boolean) => {
    setMenuOpen(open);
    wake();
  };

  // Caricamento sorgente, ripresa e recupero da 403/410 (un solo nuovo tentativo, SPEC §8).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Un aggiornamento della scheda durante la visione non deve riavviare il video.
    const { startAt, t } = readPlaybackSetup();
    let refreshed = false;
    let stalled = false;
    const start = () => {
      if (autoplayRef.current) video.play().catch(() => undefined);
    };

    if (!Hls.isSupported()) {
      const onError = () => setError(t("player.hlsUnsupported"));
      const onMeta = () => {
        if (startAt > 0) video.currentTime = startAt;
        start();
      };
      video.addEventListener("error", onError);
      video.addEventListener("loadedmetadata", onMeta);
      video.src = src;
      return () => {
        video.removeEventListener("error", onError);
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeAttribute("src");
        video.load();
      };
    }

    const hls = new Hls({
      startPosition: startAt > 0 ? startAt : -1,
      fragLoadingMaxRetry: 8,
      fragLoadingRetryDelay: 700,
      fragLoadingMaxRetryTimeout: 20_000,
      manifestLoadingMaxRetry: 5,
      levelLoadingMaxRetry: 6,
      maxBufferLength: 60,
      maxMaxBufferLength: 180,
      backBufferLength: 90,
    });
    hlsRef.current = hls;
    hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
      setLevels(data.levels.map((l, index) => ({ index, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` })));
      const preferred = preferredLevel(data.levels, preferredQuality);
      if (preferred >= 0) {
        hls.currentLevel = preferred;
        setLevel(preferred);
      }
      start();
    });
    hls.on(Hls.Events.ERROR, (_e, data: ErrorData) => {
      const code = data.response?.code;
      if (!refreshed && (code === 403 || code === 410)) {
        refreshed = true;
        const resumeAt = video.currentTime;
        void refreshPlaybackAction(mediaId, episode).then((fresh) => {
          if (!fresh.ok) {
            setError(fresh.reason);
            return;
          }
          hls.loadSource(fresh.src);
          hls.startLoad(resumeAt);
        });
        return;
      }
      if (!data.fatal) return;
      // Segmento scaduto a metà episodio: un solo ricarico dal punto attuale, poi l'errore.
      if (data.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT && !stalled) {
        stalled = true;
        hls.startLoad(video.currentTime);
        window.setTimeout(() => {
          stalled = false;
        }, 10_000);
        return;
      }
      setError(t("player.failed", { detail: data.details }));
    });
    hls.loadSource(src);
    hls.attachMedia(video);
    return () => {
      hls.destroy();
      hlsRef.current = null;
    };
  }, [src, mediaId, episode, preferredQuality]);

  // Stato dei controlli dal <video>.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      setPlaying(!video.paused);
      setTime(video.currentTime);
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setVolume(video.volume);
      setMuted(video.muted);
      setSpeed(video.playbackRate);
    };
    const events = ["play", "pause", "timeupdate", "durationchange", "volumechange", "ratechange", "loadedmetadata"];
    for (const e of events) video.addEventListener(e, sync);
    const syncBuffer = () => {
      const ranges = video.buffered;
      const next = Array.from({ length: ranges.length }, (_, i) => ({ start: ranges.start(i), end: ranges.end(i) }));
      setBuffered((current) => current.length === next.length && current.every((range, i) =>
        range.start === next[i].start && range.end === next[i].end) ? current : next);
    };
    const bufferEvents = ["progress", "timeupdate", "loadstart", "durationchange"];
    for (const event of bufferEvents) video.addEventListener(event, syncBuffer);
    const busy = () => setWaiting(true);
    const ready = () => setWaiting(false);
    const busyEvents = ["loadstart", "waiting", "seeking"];
    const readyEvents = ["canplay", "playing", "seeked", "error"];
    for (const e of busyEvents) video.addEventListener(e, busy);
    for (const e of readyEvents) video.addEventListener(e, ready);
    const onFs = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      for (const e of busyEvents) video.removeEventListener(e, busy);
      for (const e of readyEvents) video.removeEventListener(e, ready);
      for (const e of events) video.removeEventListener(e, sync);
      for (const event of bufferEvents) video.removeEventListener(event, syncBuffer);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);

  // Sottotitoli: una traccia alla volta (o nessuna).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => {
      for (let i = 0; i < video.textTracks.length; i++) video.textTracks[i].mode = i === subtitle ? "showing" : "disabled";
    };
    apply();
    video.textTracks.addEventListener("addtrack", apply);
    return () => video.textTracks.removeEventListener("addtrack", apply);
  }, [subtitle]);

  // Salvataggio posizione (con durata) ogni 5 s mentre il video avanza, più a pausa e fine; prefetch; auto next.
  // Task 011: con ogni salvataggio anche i secondi di riproduzione reale (activity calendar a minuti).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let lastSent = -1;
    let prefetched = false;
    let advancing = false;
    let disposed = false;
    // Tempo reale di riproduzione non ancora inviato: solo mentre il video va, niente pausa, buffering né salti.
    let watched = 0;
    let lastPos = video.currentTime;
    const onTick = () => {
      const pos = video.currentTime;
      const step = pos - lastPos;
      lastPos = pos;
      if (!video.paused && !video.seeking && step > 0 && step < MAX_PLAY_STEP) watched += step / (video.playbackRate || 1);
    };
    const onJump = () => {
      lastPos = video.currentTime;
    };
    // Task 013: `flush` (pausa, fine, cambio episodio, uscita) manda subito la posizione a To:Tally.
    const save = async (flush = false, advance = false) => {
      const pos = Math.floor(video.currentTime);
      const seconds = Math.floor(watched);
      if (!advance && (advancing || pos <= 0 || (pos === lastSent && seconds === 0 && !flush))) return true;
      lastSent = pos;
      const total = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;
      watched -= seconds;
      try {
        await saveProgressAction(mediaId, episode, pos, total, seconds, flush, advance);
        if (!disposed) setLastSaved(pos);
        markProgressSaved();
        return true;
      } catch {
        if (lastSent === pos) lastSent = -1;
        watched += seconds;
        return false;
      }
    };
    const goNext = async () => {
      if (!nextHref || advancing) return;
      advancing = true;
      video.pause();
      const saved = await save(true, true);
      if (disposed) return;
      if (saved) router.push(nextHref);
      else {
        advancing = false;
        setNotice(saveFailed);
      }
    };
    const advance = () => { void goNext(); };
    advanceRef.current = nextHref ? advance : null;
    const timer = setInterval(() => {
      if (!video.paused) void save();
      if (!prefetched && nextEpisode && video.duration > 0 && video.currentTime / video.duration >= PREFETCH_AT) {
        prefetched = true;
        void prefetchNextAction(mediaId, nextEpisode);
      }
    }, SAVE_EVERY_MS);
    const onPause = () => { void save(true); };
    const onLeave = () => { void save(true); };
    const onEnded = () => {
      if (nextHref && autoplayNextRef.current) advance();
      else void save(true);
    };
    video.addEventListener("timeupdate", onTick);
    video.addEventListener("seeking", onJump);
    video.addEventListener("seeked", onJump);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    window.addEventListener("pagehide", onLeave);
    return () => {
      disposed = true;
      void save(true);
      advanceRef.current = null;
      window.removeEventListener("pagehide", onLeave);
      clearInterval(timer);
      video.removeEventListener("timeupdate", onTick);
      video.removeEventListener("seeking", onJump);
      video.removeEventListener("seeked", onJump);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
    };
  }, [mediaId, episode, nextEpisode, nextHref, router, advanceRef, saveFailed]);

  // Auto skip: usa l'intervallo reale della sigla; senza, ricade sul secondo salvato + 85 s.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !autoSkip) return;
    const range = intro ?? (openingAt !== null ? { start: openingAt, end: openingAt + SKIP_OPENING } : null);
    if (!range) return;
    let done = false;
    const onTime = () => {
      if (done) return;
      const pos = video.currentTime;
      if (pos >= range.start && pos < range.end - 1) {
        done = true;
        video.currentTime = range.end;
        setNotice(t("player.openingSkipped"));
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [autoSkip, intro, openingAt, t]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2_500);
    return () => clearTimeout(t);
  }, [notice]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  }, []);
  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    const max = Number.isFinite(v.duration) ? v.duration : Infinity;
    v.currentTime = Math.max(0, Math.min(max, v.currentTime + delta));
  }, []);

  const changeVolume = useCallback((value: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, value));
    v.muted = v.volume === 0;
  }, []);

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (v) v.muted = !v.muted;
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!box) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.requestFullscreen().catch(() => setError(t("player.fullscreenUnavailable")));
  }, [box, t]);

  const togglePip = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else if (document.pictureInPictureEnabled) void v.requestPictureInPicture().catch(() => setError(t("player.pipUnavailable")));
    else setError(t("player.pipUnsupported"));
  }, [t]);

  // Scorciatoie da tastiera (fuori dai campi di testo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Node && box?.contains(e.target)) wake();
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const v = videoRef.current;
      if (!v) return;
      const actions: Record<string, () => void> = {
        " ": togglePlay,
        k: togglePlay,
        ArrowLeft: () => seekBy(-SEEK_STEP),
        j: () => seekBy(-SEEK_STEP),
        ArrowRight: () => seekBy(SEEK_STEP),
        l: () => seekBy(SEEK_STEP),
        ArrowUp: () => changeVolume(v.volume + VOLUME_STEP),
        ArrowDown: () => changeVolume(v.volume - VOLUME_STEP),
        m: toggleMute,
        f: toggleFullscreen,
        p: togglePip,
      };
      const action = actions[e.key];
      if (!action) return;
      wake();
      // Spazio su un pulsante lo attiverebbe due volte.
      if (e.key === " " && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [box, togglePlay, seekBy, changeVolume, toggleMute, toggleFullscreen, togglePip, wake]);

  const changeLevel = (value: number) => {
    setLevel(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value;
  };
  const changeSpeed = (value: number) => {
    const v = videoRef.current;
    if (v) v.playbackRate = value;
  };
  const percentOf = (seconds: number) => duration > 0 ? Math.min(100, Math.max(0, seconds / duration * 100)) : 0;
  const segment = ({ start, end }: { start: number; end: number }) => ({
    left: `${percentOf(start)}%`,
    width: `${Math.max(0, percentOf(end) - percentOf(start))}%`,
  });

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={setBox}
        className={cn("group relative overflow-hidden bg-black", !controlsVisible && "cursor-none")}
        data-testid="player-box"
        data-controls={controlsVisible ? "visible" : "hidden"}
        // Per i test e2e: ultima posizione salvata e punto di ripresa (non più scritti sotto il player, task 008).
        data-saved-position={lastSaved ?? undefined}
        data-resume-from={startAt}
        onPointerMove={wake}
        onPointerDownCapture={() => {
          setKeyboardFocus(false);
          wake();
        }}
      >
        <video
          ref={videoRef}
          playsInline
          data-testid="player"
          className="aspect-video w-full bg-black"
          onClick={togglePlay}
          onDoubleClick={toggleFullscreen}
        >
          {subs.map((s) => (
            <track key={s.src} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} />
          ))}
        </video>
        {waiting && !error ? (
          <AppLoader size={88} className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        ) : (
          !playing && (
            <span aria-hidden className="glass pointer-events-none absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full">
              <Play className="size-7 translate-x-0.5 fill-current" />
            </span>
          )
        )}
        {notice && (
          <p role="status" className="glass absolute top-3 right-3 rounded-full px-3 py-1.5 text-caption font-semibold">
            {notice}
          </p>
        )}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-linear-to-b from-transparent via-black/55 to-black/85 px-3 pt-10 pb-2 transition-opacity duration-200",
            hiddenWhenIdle,
          )}
          role="toolbar"
          aria-label={t("player.controls")}
          onFocusCapture={(event) => {
            setKeyboardFocus(event.target.matches(":focus-visible"));
            wake();
          }}
          onBlurCapture={() => setKeyboardFocus(false)}
        >
          <div className="player-timeline relative flex h-5 w-full items-center">
            <div aria-hidden className="player-timeline-rail pointer-events-none absolute inset-x-[5px] h-1 overflow-hidden rounded-full bg-neutral-700">
              {buffered.map((range) => (
                <span key={range.start} className="absolute inset-y-0 bg-neutral-400" style={segment(range)} />
              ))}
              <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${percentOf(time)}%` }} />
              {duration > 0 && intro && <span className="absolute inset-y-0 rounded-full bg-success" style={segment(intro)} data-testid="marker-intro" />}
              {duration > 0 && outro && <span className="absolute inset-y-0 rounded-full bg-rank-gold" style={segment(outro)} data-testid="marker-outro" />}
            </div>
            <input
              type="range"
              aria-label={t("player.position")}
              min={0}
              max={duration || 0}
              step={1}
              value={Math.min(time, duration || 0)}
              onChange={(e) => {
                const v = videoRef.current;
                if (v) v.currentTime = Number(e.target.value);
              }}
              className="player-timeline-input relative h-full w-full cursor-pointer"
            />
          </div>
          <div className="flex flex-wrap items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={togglePlay} aria-label={playing ? t("player.pause") : t("player.play")} data-testid="play-toggle">
              {playing ? <Pause aria-hidden className="fill-current" /> : <Play aria-hidden className="fill-current" />}
            </Button>
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={toggleMute} aria-label={muted ? t("player.unmute") : t("player.mute")}>
              {muted || volume === 0 ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
            </Button>
            <input
              type="range"
              aria-label={t("player.volume")}
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              className="hidden h-1 w-16 cursor-pointer accent-ink sm:block"
            />
            <span className="px-2 font-mono text-caption font-semibold text-white/90 tabular-nums" data-testid="player-time">
              {formatSeconds(Math.floor(time))} / {formatSeconds(Math.floor(duration))}
            </span>
            <div className="ml-auto flex items-center gap-0.5">
              <Button variant="ghost" size="icon-sm" className={cn(CTL, "relative")} onClick={() => seekBy(-SEEK_STEP)} aria-label={t("player.backStep", { n: SEEK_STEP })}>
                <Undo2 aria-hidden className="-translate-y-0.5" />
                <span aria-hidden className="absolute right-1 bottom-1 rounded bg-black px-0.5 text-[9px] leading-none">{SEEK_STEP}</span>
              </Button>
              <Button variant="ghost" size="icon-sm" className={cn(CTL, "relative")} onClick={() => seekBy(SEEK_STEP)} aria-label={t("player.forwardStep", { n: SEEK_STEP })}>
                <Redo2 aria-hidden className="-translate-y-0.5" />
                <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black px-0.5 text-[9px] leading-none">{SEEK_STEP}</span>
              </Button>
              <DropdownMenu onOpenChange={changeMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className={cn(CTL, subtitle >= 0 && "text-brand")} aria-label={t("player.subtitles")}>
                    <Captions aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" container={box}>
                  <DropdownMenuLabel>{t("player.subtitles")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(subtitle)} onValueChange={(v) => setSubtitle(Number(v))}>
                    <DropdownMenuRadioItem value="-1">{t("player.off")}</DropdownMenuRadioItem>
                    {subs.map((s, i) => (
                      <DropdownMenuRadioItem key={s.src} value={String(i)}>
                        {s.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu onOpenChange={changeMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className={CTL} aria-label={t("player.settings")}>
                    <Settings aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" container={box}>
                  <DropdownMenuLabel>{t("player.quality")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(level)} onValueChange={(v) => changeLevel(Number(v))}>
                    <DropdownMenuRadioItem value="-1">{t("player.auto")}</DropdownMenuRadioItem>
                    {levels.map((l) => (
                      <DropdownMenuRadioItem key={l.index} value={String(l.index)}>
                        {l.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>{t("player.speed")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(speed)} onValueChange={(v) => changeSpeed(Number(v))}>
                    {SPEEDS.map((s) => (
                      <DropdownMenuRadioItem key={s} value={String(s)}>
                        {s === 1 ? t("player.normal") : `${s}×`}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" size="icon-sm" className={CTL} onClick={togglePip} aria-label={t("player.pip")}>
                <PictureInPicture2 aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" className={CTL} onClick={toggleFullscreen} aria-label={fullscreen ? t("player.exitFullscreen") : t("player.fullscreen")}>
                {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
              </Button>
            </div>
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-body-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
