"use client";

import Hls, { type ErrorData } from "hls.js";
import {
  Camera,
  FastForward,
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
import { useCallback, useEffect, useRef, useState } from "react";
import { prefetchNextAction, refreshPlaybackAction, saveOpeningAtAction, saveProgressAction } from "@/app/_actions";
import { Button } from "@/components/ui/button";

/** Pulsanti dei controlli sopra il video (task 007): bianchi su scrim scuro. */
const CTL = "size-9 rounded-full text-white hover:bg-white/15 hover:text-white";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatSeconds } from "@/lib/labels";
import type { Preferences } from "@/server/preferences";

export type PlayerSub = { lang: string; label: string; src: string };
export type PlayerOptions = {
  preferredQuality: Preferences["preferredQuality"];
  subtitlesEnabled: boolean;
  autoplay: boolean;
  autoplayNext: boolean;
  autoSkip: boolean;
};

type Props = {
  mediaId: number;
  anilistId: number;
  episode: number;
  src: string;
  subs: PlayerSub[];
  startAt: number;
  options: PlayerOptions;
  /** Secondo dell'opening imparato da un "Salta 85 s" manuale (Auto skip). */
  openingAt: number | null;
  nextHref: string | null;
  nextEpisode: number | null;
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
const SEEK_STEP = 10;
const SKIP_OPENING = 85;
const VOLUME_STEP = 0.1;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Player HLS interno (SPEC §3.5–3.7, task 006) con controlli propri: play/pausa,
 * volume, tempo, ±10 s, salta 85 s, screenshot, impostazioni (qualità,
 * velocità, sottotitoli), PiP, schermo intero e scorciatoie da tastiera.
 * Carica solo path locali /api/proxy.
 */
export function Player({ mediaId, anilistId, episode, src, subs, startAt, options, openingAt, nextHref, nextEpisode }: Props) {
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
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [subtitle, setSubtitle] = useState(subtitlesEnabled && subs.length > 0 ? 0 : -1);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Caricamento sorgente, ripresa e recupero da 403/410 (un solo nuovo tentativo, SPEC §8).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let refreshed = false;
    const start = () => {
      if (autoplayRef.current) video.play().catch(() => undefined);
    };

    if (!Hls.isSupported()) {
      const onError = () => setError("Questo browser non riesce a riprodurre lo stream HLS.");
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

    const hls = new Hls({ startPosition: startAt > 0 ? startAt : -1 });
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
      if (data.fatal) setError(`Riproduzione non riuscita (${data.details}).`);
    });
    hls.loadSource(src);
    hls.attachMedia(video);
    return () => {
      hls.destroy();
      hlsRef.current = null;
    };
  }, [src, startAt, mediaId, episode, preferredQuality]);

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
    const onFs = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      for (const e of events) video.removeEventListener(e, sync);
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
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let lastSent = -1;
    let prefetched = false;
    const save = () => {
      const pos = Math.floor(video.currentTime);
      if (pos <= 0 || pos === lastSent) return;
      lastSent = pos;
      const total = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;
      void saveProgressAction(mediaId, episode, pos, total).then(() => setLastSaved(pos));
    };
    const timer = setInterval(() => {
      if (!video.paused) save();
      if (!prefetched && nextEpisode && video.duration > 0 && video.currentTime / video.duration >= PREFETCH_AT) {
        prefetched = true;
        void prefetchNextAction(mediaId, nextEpisode);
      }
    }, SAVE_EVERY_MS);
    const onEnded = () => {
      save();
      if (nextHref && autoplayNext) router.push(nextHref);
    };
    video.addEventListener("pause", save);
    video.addEventListener("ended", onEnded);
    return () => {
      clearInterval(timer);
      video.removeEventListener("pause", save);
      video.removeEventListener("ended", onEnded);
    };
  }, [mediaId, episode, nextEpisode, nextHref, router, autoplayNext]);

  // Auto skip: se l'opening è noto, lo salta una volta per episodio.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !autoSkip || openingAt === null) return;
    let done = false;
    const onTime = () => {
      if (done) return;
      const t = video.currentTime;
      if (t >= openingAt && t < openingAt + SKIP_OPENING - 1) {
        done = true;
        video.currentTime = openingAt + SKIP_OPENING;
        setNotice("Opening saltato (Auto skip).");
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [autoSkip, openingAt]);

  const flash = (text: string) => {
    setNotice(text);
  };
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

  const skipOpening = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    void saveOpeningAtAction(anilistId, Math.floor(v.currentTime));
    seekBy(SKIP_OPENING);
  }, [anilistId, seekBy]);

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
    else void box.requestFullscreen().catch(() => setError("Schermo intero non disponibile."));
  }, [box]);

  const togglePip = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else if (document.pictureInPictureEnabled) void v.requestPictureInPicture().catch(() => setError("Picture-in-picture non disponibile."));
    else setError("Picture-in-picture non disponibile in questo browser.");
  }, []);

  /** Screenshot del fotogramma corrente: PNG scaricato in locale, niente rete. */
  const screenshot = useCallback(() => {
    const v = videoRef.current;
    if (!v || v.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `anistream-${anilistId}-ep${episode}-${Math.floor(v.currentTime)}s.png`;
    a.click();
    flash("Screenshot salvato.");
  }, [anilistId, episode]);

  // Scorciatoie da tastiera (fuori dai campi di testo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
        s: skipOpening,
      };
      const action = actions[e.key];
      if (!action) return;
      // Spazio su un pulsante lo attiverebbe due volte.
      if (e.key === " " && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seekBy, changeVolume, toggleMute, toggleFullscreen, togglePip, skipOpening]);

  const changeLevel = (value: number) => {
    setLevel(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value;
  };
  const changeSpeed = (value: number) => {
    const v = videoRef.current;
    if (v) v.playbackRate = value;
  };

  return (
    <div className="flex flex-col gap-2">
      <div ref={setBox} className="group relative overflow-hidden rounded-lg border border-line bg-black shadow-card" data-testid="player-box">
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
        {!playing && (
          <span aria-hidden className="glass pointer-events-none absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full">
            <Play className="size-7 translate-x-0.5 fill-current" />
          </span>
        )}
        {notice && (
          <p role="status" className="glass absolute top-3 left-3 rounded-full px-3 py-1.5 text-caption font-semibold">
            {notice}
          </p>
        )}
        <div
          className="absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-linear-to-b from-transparent via-black/55 to-black/85 px-3 pt-10 pb-2"
          role="toolbar"
          aria-label="Controlli del player"
        >
          <input
            type="range"
            aria-label="Posizione"
            min={0}
            max={duration || 0}
            step={1}
            value={Math.min(time, duration || 0)}
            onChange={(e) => {
              const v = videoRef.current;
              if (v) v.currentTime = Number(e.target.value);
            }}
            className="h-1.5 w-full cursor-pointer accent-brand"
          />
          <div className="flex flex-wrap items-center gap-0.5">
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={togglePlay} aria-label={playing ? "Pausa (k)" : "Play (k)"} data-testid="play-toggle">
              {playing ? <Pause aria-hidden className="fill-current" /> : <Play aria-hidden className="fill-current" />}
            </Button>
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={() => seekBy(-SEEK_STEP)} aria-label="Indietro 10 secondi (←)">
              <Undo2 aria-hidden />
            </Button>
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={() => seekBy(SEEK_STEP)} aria-label="Avanti 10 secondi (→)">
              <Redo2 aria-hidden />
            </Button>
            <Button variant="ghost" size="icon-sm" className={CTL} onClick={toggleMute} aria-label={muted ? "Riattiva audio (m)" : "Disattiva audio (m)"}>
              {muted || volume === 0 ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
            </Button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              className="h-1 w-20 cursor-pointer accent-ink"
            />
            <span className="px-2 font-mono text-caption font-semibold text-white/90 tabular-nums" data-testid="player-time">
              {formatSeconds(Math.floor(time))} / {formatSeconds(Math.floor(duration))}
            </span>
            <div className="ml-auto flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={skipOpening}
                aria-label="Salta 85 secondi (s)"
                className="glass h-8 rounded-full px-3 text-white hover:bg-white/20 hover:text-white"
              >
                <FastForward aria-hidden /> 85 s
              </Button>
              <Button variant="ghost" size="icon-sm" className={CTL} onClick={screenshot} aria-label="Screenshot">
                <Camera aria-hidden />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className={CTL} aria-label="Impostazioni">
                    <Settings aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" container={box}>
                  <DropdownMenuLabel>Qualità</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(level)} onValueChange={(v) => changeLevel(Number(v))}>
                    <DropdownMenuRadioItem value="-1">Auto</DropdownMenuRadioItem>
                    {levels.map((l) => (
                      <DropdownMenuRadioItem key={l.index} value={String(l.index)}>
                        {l.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Velocità</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(speed)} onValueChange={(v) => changeSpeed(Number(v))}>
                    {SPEEDS.map((s) => (
                      <DropdownMenuRadioItem key={s} value={String(s)}>
                        {s === 1 ? "Normale" : `${s}×`}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Sottotitoli</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={String(subtitle)} onValueChange={(v) => setSubtitle(Number(v))}>
                    <DropdownMenuRadioItem value="-1">Disattivati</DropdownMenuRadioItem>
                    {subs.map((s, i) => (
                      <DropdownMenuRadioItem key={s.src} value={String(i)}>
                        {s.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" size="icon-sm" className={CTL} onClick={togglePip} aria-label="Picture-in-picture (p)">
                <PictureInPicture2 aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" className={CTL} onClick={toggleFullscreen} aria-label={fullscreen ? "Esci da schermo intero (f)" : "Schermo intero (f)"}>
                {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1 text-caption text-ink-subtle">
        <p>
          Tasti: <kbd className="font-mono">spazio</kbd>/<kbd className="font-mono">k</kbd> play-pausa · <kbd className="font-mono">←/→</kbd> ±10 s ·{" "}
          <kbd className="font-mono">↑/↓</kbd> volume · <kbd className="font-mono">m</kbd> muto · <kbd className="font-mono">s</kbd> salta 85 s ·{" "}
          <kbd className="font-mono">p</kbd> PiP · <kbd className="font-mono">f</kbd> schermo intero
        </p>
        <span data-testid="progress-status" className="font-mono">
          {lastSaved !== null ? `Posizione salvata: ${lastSaved}s` : startAt > 0 ? `Ripresa da ${startAt}s` : ""}
        </span>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-body-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
