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
  TriangleAlert,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { prefetchNextAction, refreshPlaybackAction, saveProgressAction } from "@/app/_actions";
import { reportPlayerProblem } from "@/app/_actions/log";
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
export type SourceLink = { key: string; label: string; href: string; current: boolean };
export type ResolvedPlayback = Extract<Awaited<ReturnType<typeof refreshPlaybackAction>>, { ok: true }>;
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
  src: string | null;
  subs: PlayerSub[];
  startAt: number;
  sourceKey?: string;
  initialError?: string;
  initialNotice?: string;
  optionNotice?: { message: string };
  onChangeServer?: () => void;
  onSourceResolved: (playback: ResolvedPlayback) => void;
  selectSourceRef: RefObject<((key: string) => void) | null>;
  serverNumber: number;
  options: PlayerOptions;
  /** Secondo dell'opening per Auto skip (salvato o arrivato dalla sync; task 008: non si impara più). */
  openingAt: number | null;
  intro: { start: number; end: number } | null;
  outro: { start: number; end: number } | null;
  nextHref: string | null;
  nextEpisode: number | null;
  advanceRef: RefObject<(() => void) | null>;
};

type Level = { index: number; label: string; height: number; bitrate: number };
type Snapshot = { time: number; playing: boolean; speed: number };
type Segment = { start: number; end: number } | null;
type Notice = { id: number; message: string };

function PlayerNotice({ notice, dismiss }: { notice: Notice; dismiss: (id: number) => void }) {
  const { t } = useI18n();
  useEffect(() => {
    const timer = setTimeout(() => dismiss(notice.id), 5_000);
    return () => clearTimeout(timer);
  }, [notice.id, dismiss]);
  return (
    <div role="status" className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-neutral-950/95 px-3 py-1.5 text-caption text-white shadow-card">
      {notice.message}
      <Button variant="ghost" size="icon-sm" className="size-7 shrink-0 text-white hover:bg-white/15 hover:text-white" aria-label={t("player.dismiss")} onClick={() => dismiss(notice.id)}>
        <X aria-hidden className="size-4" />
      </Button>
    </div>
  );
}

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
export function Player({
  mediaId, episode, src: initialSrc, subs: initialSubs, startAt, options, openingAt, intro, outro,
  nextHref, nextEpisode, advanceRef, initialError, initialNotice, optionNotice, onChangeServer, sourceKey,
  onSourceResolved, selectSourceRef, serverNumber,
}: Props) {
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
  const [stream, setStream] = useState({ src: initialSrc, subs: initialSubs, intro, outro, key: sourceKey });
  const { src, subs } = stream;
  const resumeOnLoad = useRef<Snapshot | null>(null);
  const changingStream = useRef(false);
  const desiredQuality = useRef<"auto" | Level | undefined>(undefined);
  const desiredSubtitle = useRef<PlayerSub | null>(subtitlesEnabled ? initialSubs[0] ?? null : null);
  const serverRef = useRef(serverNumber);
  useEffect(() => { serverRef.current = serverNumber; }, [serverNumber]);
  const retryPending = useRef(false);
  const mounted = useRef(false);
  const openingSkipped = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const { t } = useI18n();
  const saveFailed = t("player.saveFailed");
  const saveQueued = t("player.writeQueued");
  const report = useCallback((event: Parameters<typeof reportPlayerProblem>[0]["event"], fields: Partial<Parameters<typeof reportPlayerProblem>[0]> = {}) => {
    const time = videoRef.current?.currentTime ?? 0;
    void reportPlayerProblem({ ...fields, event, mediaId, episode, position: Math.floor(time), server: serverRef.current || undefined }).catch(() => undefined);
  }, [mediaId, episode]);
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
  const [notices, setNotices] = useState<Notice[]>(() => initialNotice ? [{ id: 0, message: initialNotice }] : []);
  const noticeSequence = useRef(0);
  const addNotice = useCallback((message: string) => {
    const id = ++noticeSequence.current;
    setNotices((current) => current.some((item) => item.message === message) ? current : [...current.slice(-3), { id, message }]);
  }, []);
  const dismissNotice = useCallback((id: number) => {
    setNotices((current) => current.filter((item) => item.id !== id));
  }, []);
  const notifyOption = useEffectEvent((message: string) => {
    addNotice(message);
    report(message === saveQueued ? "queued" : "preferences");
  });
  useEffect(() => {
    if (optionNotice) notifyOption(optionNotice.message);
  }, [optionNotice]);
  const reportInitialNotice = useEffectEvent(() => report("totally"));
  useEffect(() => {
    if (initialNotice) reportInitialNotice();
  }, [initialNotice]);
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
  const capturePlayback = useCallback((): Snapshot => {
    const video = videoRef.current;
    if (resumeOnLoad.current) return resumeOnLoad.current;
    return {
      time: video?.readyState ? video.currentTime : startAt,
      playing: video?.readyState ? !video.paused : autoplayRef.current,
      speed: video?.playbackRate ?? 1,
    };
  }, [startAt]);
  const installPlayback = useCallback((fresh: ResolvedPlayback, resume: Snapshot) => {
    changingStream.current = true;
    resumeOnLoad.current = resume;
    const track = desiredSubtitle.current;
    const selected = track ? fresh.subs.findIndex((s) => s.lang === track.lang && s.label === track.label) : -1;
    setSubtitle(selected >= 0 || !track ? selected : fresh.subs.findIndex((s) => s.lang === track.lang));
    setWaiting(true);
    setError(null);
    setStream({ src: fresh.src, subs: fresh.subs, intro: fresh.intro ?? null, outro: fresh.outro ?? null, key: fresh.sourceKey });
    onSourceResolved(fresh);
  }, [onSourceResolved]);
  const changePlayback = useCallback(async (requested?: string) => {
    const video = videoRef.current;
    if (!video || retryPending.current) return;
    retryPending.current = true;
    setRetrying(true);
    if (!requested) report("retry");
    try {
      const fresh = await refreshPlaybackAction(mediaId, episode, requested ?? stream.key, !requested);
      if (!mounted.current) return;
      if (!fresh.ok) {
        report(requested ? "source" : "refreshFailed");
        if (requested && !error) addNotice(t(fresh.reason));
        else setError(t(fresh.reason));
        return;
      }
      installPlayback(fresh, capturePlayback());
    } catch {
      if (!mounted.current) return;
      report(requested ? "source" : "refreshFailed");
      if (requested && !error) addNotice(t("player.playbackError"));
      else setError(t("player.playbackError"));
    } finally {
      retryPending.current = false;
      if (mounted.current) setRetrying(false);
    }
  }, [addNotice, capturePlayback, episode, error, installPlayback, mediaId, report, stream.key, t]);
  useEffect(() => {
    selectSourceRef.current = (key) => { void changePlayback(key); };
    return () => { selectSourceRef.current = null; };
  }, [changePlayback, selectSourceRef]);

  // Caricamento sorgente, ripresa e recupero da 403/410 (un solo nuovo tentativo, SPEC §8).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    // Un aggiornamento della scheda durante la visione non deve riavviare il video.
    const { startAt, t } = readPlaybackSetup();
    const resume = resumeOnLoad.current;
    const position = resume?.time ?? startAt;
    let refreshed = false;
    let stalled = false;
    const start = () => {
      if (resume) {
        video.defaultPlaybackRate = resume.speed;
        video.playbackRate = resume.speed;
      }
      if (resume?.playing ?? autoplayRef.current) video.play().catch(() => undefined);
    };
    const onMeta = () => {
      const limit = Number.isFinite(video.duration) ? video.duration : position;
      if (position > 0) video.currentTime = Math.min(position, limit);
      resumeOnLoad.current = null;
      changingStream.current = false;
      if (resume || !Hls.isSupported()) start();
    };
    video.addEventListener("loadedmetadata", onMeta, { once: true });

    if (!Hls.isSupported()) {
      const onError = () => {
        report("native");
        setError(t("player.hlsUnsupported"));
      };
      video.addEventListener("error", onError);
      video.src = src;
      return () => {
        video.removeEventListener("error", onError);
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeAttribute("src");
        video.load();
      };
    }

    const hls = new Hls({
      startPosition: position > 0 ? position : -1,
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
      const choices = data.levels.map((l, index) => ({ index, height: l.height, bitrate: l.bitrate, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` }));
      setLevels(choices);
      const saved = desiredQuality.current;
      const preferred = saved === "auto" ? -1 : saved
        ? choices.find(({ height, bitrate }) => height === saved.height && bitrate === saved.bitrate)?.index
          ?? choices.find(({ height }) => height === saved.height)?.index ?? preferredLevel(data.levels, preferredQuality)
        : preferredLevel(data.levels, preferredQuality);
      hls.startLevel = preferred;
      if (preferred >= 0) hls.loadLevel = preferred;
      setLevel(preferred);
      if (!resume) start();
    });
    hls.on(Hls.Events.ERROR, (_e, data: ErrorData) => {
      const code = data.response?.code;
      report("hls", { status: code, detail: data.details, fatal: data.fatal });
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
      setError(t("player.playbackError"));
    });
    hls.loadSource(src);
    hls.attachMedia(video);
    return () => {
      video.removeEventListener("loadedmetadata", onMeta);
      hls.destroy();
      hlsRef.current = null;
    };
  }, [src, stream, mediaId, episode, preferredQuality, report]);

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
  }, [subtitle, subs]);

  // Salvataggio posizione (con durata) ogni 5 s mentre il video avanza, più a pausa e fine; prefetch; auto next.
  // Task 011: con ogni salvataggio anche i secondi di riproduzione reale (activity calendar a minuti).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let lastSent = -1;
    let prefetched = false;
    let advancing = false;
    let disposed = false;
    let warnedAboutQueue = false;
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
      if (changingStream.current && !advance) return true;
      const pos = Math.floor(video.currentTime);
      const seconds = Math.floor(watched);
      if (!advance && (advancing || pos <= 0 || (pos === lastSent && seconds === 0 && !flush))) return true;
      lastSent = pos;
      const total = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;
      watched -= seconds;
      try {
        const { queued } = await saveProgressAction(mediaId, episode, pos, total, seconds, flush, advance);
        if (!disposed) {
          setLastSaved(pos);
          if (queued && !warnedAboutQueue) {
            addNotice(saveQueued);
            report("queued");
          }
          warnedAboutQueue = queued;
        }
        markProgressSaved();
        return true;
      } catch {
        if (lastSent === pos) lastSent = -1;
        watched += seconds;
        if (!disposed) {
          addNotice(saveFailed);
          report("progress");
        }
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
        addNotice(saveFailed);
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
  }, [mediaId, episode, nextEpisode, nextHref, router, advanceRef, saveFailed, saveQueued, addNotice, report]);

  // Auto skip: usa l'intervallo reale della sigla; senza, ricade sul secondo salvato + 85 s.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !autoSkip) return;
    const range = stream.intro ?? (openingAt !== null ? { start: openingAt, end: openingAt + SKIP_OPENING } : null);
    if (!range) return;
    const onTime = () => {
      if (openingSkipped.current || changingStream.current) return;
      const pos = video.currentTime;
      if (pos >= range.start && pos < range.end - 1) {
        openingSkipped.current = true;
        video.currentTime = range.end;
        addNotice(t("player.openingSkipped"));
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [autoSkip, stream.intro, openingAt, t, addNotice]);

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
    else void box.requestFullscreen().catch(() => {
      addNotice(t("player.fullscreenUnavailable"));
      report("fullscreen");
    });
  }, [box, t, addNotice, report]);

  const togglePip = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else if (document.pictureInPictureEnabled) void v.requestPictureInPicture().catch(() => {
      addNotice(t("player.pipUnavailable"));
      report("pip");
    });
    else {
      addNotice(t("player.pipUnsupported"));
      report("pip");
    }
  }, [t, addNotice, report]);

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
    desiredQuality.current = levels.find(({ index }) => index === value) ?? "auto";
    setLevel(value);
    if (hlsRef.current) hlsRef.current.nextLevel = value;
  };
  const changeSubtitle = (value: number) => {
    desiredSubtitle.current = subs[value] ?? null;
    setSubtitle(value);
  };
  const changeSpeed = (value: number) => {
    const v = videoRef.current;
    if (v) v.playbackRate = value;
  };
  const percentOf = (seconds: number) => duration > 0 ? Math.min(100, Math.max(0, seconds / duration * 100)) : 0;
  const segment = ({ start, end }: NonNullable<Segment>) => ({
    left: `${percentOf(start)}%`,
    width: `${Math.max(0, percentOf(end) - percentOf(start))}%`,
  });

  return (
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
            <track key={s.src} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label}
              onError={() => {
                addNotice(t("player.subtitlesFailed"));
                report("subtitles");
              }} />
          ))}
        </video>
        {waiting && !error ? (
          <AppLoader size={88} className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
        ) : (
          !playing && !error && (
            <span aria-hidden className="glass pointer-events-none absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full">
              <Play className="size-7 translate-x-0.5 fill-current" />
            </span>
          )
        )}
        {error && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/80 p-2 text-center text-white">
            <div className="flex max-w-sm flex-col items-center gap-2.5">
              <TriangleAlert aria-hidden className="size-6 text-warning sm:size-8" />
              <p role="alert" data-testid="player-error" className="text-body-sm font-semibold">{error}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" size="sm" onClick={() => changePlayback()} disabled={retrying}>
                  {t(retrying ? "player.retrying" : "common.retry")}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="border border-white/30 bg-black text-white hover:bg-white/15 hover:text-white" onClick={onChangeServer} disabled={!onChangeServer}>
                  {t("player.changeServer")}
                </Button>
              </div>
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute top-2 right-2 z-20 flex max-w-[86%] flex-col items-end gap-1.5">
          {notices.map((notice) => <PlayerNotice key={notice.id} notice={notice} dismiss={dismissNotice} />)}
        </div>
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-linear-to-b from-transparent via-black/55 to-black/85 px-3 pt-10 pb-2 transition-opacity duration-200",
            hiddenWhenIdle,
          )}
          role="toolbar"
          aria-label={t("player.controls")}
          inert={!!error}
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
              {duration > 0 && stream.intro && <span className="absolute inset-y-0 rounded-full bg-success" style={segment(stream.intro)} data-testid="marker-intro" />}
              {duration > 0 && stream.outro && <span className="absolute inset-y-0 rounded-full bg-rank-gold" style={segment(stream.outro)} data-testid="marker-outro" />}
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
                  <DropdownMenuRadioGroup value={String(subtitle)} onValueChange={(v) => changeSubtitle(Number(v))}>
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
  );
}
