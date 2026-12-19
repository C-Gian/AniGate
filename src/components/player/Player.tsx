"use client";

import Hls from "hls.js";
import {
  Captions,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Redo2,
  Settings,
  SkipBack,
  SkipForward,
  TriangleAlert,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useContext, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { discardPlaybackAction, prefetchNextAction, refreshPlaybackAction, saveProgressAction } from "@/app/_actions";
import { reportPlayerProblem } from "@/app/_actions/log";
import { Button } from "@/components/ui/button";

/** Pulsanti dei controlli sopra il video (task 007): bianchi su scrim scuro. */
const CTL = "size-8 rounded-full text-white hover:bg-white/15 hover:text-white sm:size-9";
const EPISODE_CTL = "h-8 gap-1 rounded-full px-2 text-caption text-white hover:bg-white/15 hover:text-white sm:h-9";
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
import { PreviewStoreContext } from "@/components/media/preview-store";
import { WatchScreenContext } from "@/components/watch/WatchScreen";
import { bindHlsRecovery, HLS_LOAD_POLICIES, newIncident, type PlaybackSnapshot, type ReportPlayer } from "./hls-recovery";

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
  anilistId: number;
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
  previousHref: string | null;
  nextHref: string | null;
  nextEpisode: number | null;
};

type Level = { index: number; label: string; height: number; bitrate: number };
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
const SEEK_STEP = 10;
/** Auto skip: durata dell'opening saltata a partire da `openingAt`. */
const SKIP_OPENING = 85;
/** Task 008: in riproduzione i controlli (e le sorgenti) spariscono dopo 3 s senza mouse né tastiera. */
const HIDE_CONTROLS_MS = 3_000;
const VOLUME_STEP = 0.1;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLTextAreaElement
    || target instanceof HTMLInputElement && /^(text|search|email|password|url|tel|number|date|datetime-local|month|week|time)$/.test(target.type);
}

/**
 * Player HLS interno (SPEC §3.5–3.7, task 006) con controlli propri: play/pausa,
 * volume, tempo, salti, qualità, velocità, sottotitoli, PiP,
 * schermo intero e scorciatoie da tastiera. I controlli sono visibili in pausa, con il
 * mouse sul video o usando la tastiera; in riproduzione spariscono dopo 3 s.
 * Carica solo path locali /api/proxy.
 */
export function Player({
  mediaId, anilistId, episode, src: initialSrc, subs: initialSubs, startAt, options, openingAt, intro, outro,
  previousHref, nextHref, nextEpisode, initialError, initialNotice, optionNotice, onChangeServer, sourceKey,
  onSourceResolved, selectSourceRef, serverNumber,
}: Props) {
  const { preferredQuality, autoplay, autoplayNext, autoSkip, subtitlesEnabled } = options;
  const router = useRouter();
  const { getHost, takeStart, setStart } = useContext(WatchScreenContext)!;
  const previewStore = useContext(PreviewStoreContext);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const navigateEpisode = useRef<((direction: "previous" | "next") => void) | null>(null);
  const continued = useRef(false);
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
  const resumeOnLoad = useRef<PlaybackSnapshot | null>(null);
  const recovery = useRef<ReturnType<typeof newIncident> | null>(null);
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
  const report = useCallback<ReportPlayer>((event, fields = {}) => {
    const time = recovery.current?.snapshot.time ?? videoRef.current?.currentTime ?? 0;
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
  const seekTarget = useRef<number | null>(null);
  const openingStart = stream.intro?.start ?? openingAt;
  const openingEnd = stream.intro?.end ?? (openingAt === null ? null : openingAt + SKIP_OPENING);
  const seekTo = useCallback((time: number, manual = true) => {
    const video = videoRef.current;
    if (!video) return;
    const max = Number.isFinite(video.duration) ? video.duration : Infinity;
    const target = Math.max(0, Math.min(max, time));
    if (manual) {
      if (openingStart !== null && openingEnd !== null && target >= openingStart && target < openingEnd) openingSkipped.current = true;
      if (resumeOnLoad.current) resumeOnLoad.current.time = target;
      if (recovery.current) {
        recovery.current.snapshot.time = target;
        recovery.current.target = target;
      }
    }
    setTime(target);
    if (!video.seeking && video.readyState && video.currentTime === target) {
      seekTarget.current = null;
      return;
    }
    seekTarget.current = target;
    if (video.readyState) video.currentTime = target;
  }, [openingStart, openingEnd]);
  const applyInitialSeek = useEffectEvent((target: number) => seekTo(target, false));
  const syncBuffer = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const ranges = video.buffered;
    const next = Array.from({ length: ranges.length }, (_, i) => ({ start: ranges.start(i), end: ranges.end(i) }));
    setBuffered((current) => current.length === next.length && current.every((range, i) =>
      range.start === next[i].start && range.end === next[i].end) ? current : next);
  }, []);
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
  const capturePlayback = useCallback((): PlaybackSnapshot => {
    const video = videoRef.current;
    if (resumeOnLoad.current) return resumeOnLoad.current;
    return {
      time: seekTarget.current ?? (video?.readyState ? video.currentTime : startAt),
      playing: video?.readyState ? !video.paused : autoplayRef.current,
      speed: video?.playbackRate ?? 1,
    };
  }, [startAt]);
  const preparePlayback = useCallback((resume: PlaybackSnapshot) => {
    changingStream.current = true;
    resumeOnLoad.current = resume;
    setWaiting(true);
  }, []);
  const installPlayback = useCallback((fresh: ResolvedPlayback, resume: PlaybackSnapshot) => {
    preparePlayback(resume);
    const track = desiredSubtitle.current;
    const selected = track ? fresh.subs.findIndex((s) => s.lang === track.lang && s.label === track.label) : -1;
    setSubtitle(selected >= 0 || !track ? selected : fresh.subs.findIndex((s) => s.lang === track.lang));
    setError(null);
    setStream({ src: fresh.src, subs: fresh.subs, intro: fresh.intro ?? null, outro: fresh.outro ?? null, key: fresh.sourceKey });
    onSourceResolved(fresh);
  }, [onSourceResolved, preparePlayback]);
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
      const resume = capturePlayback();
      recovery.current = requested ? null : { ...newIncident(resume), refreshed: true };
      installPlayback(fresh, resume);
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

  const captureForRecovery = useEffectEvent(capturePlayback);
  const refreshAfterFailure = useEffectEvent(async (resume: PlaybackSnapshot, signal: AbortSignal) => {
    try {
      const fresh = await refreshPlaybackAction(mediaId, episode, stream.key);
      if (signal.aborted) return true;
      if (!fresh.ok) return false;
      installPlayback(fresh, resume);
      return true;
    } catch {
      return false;
    }
  });
  const blockAfterFailure = useEffectEvent((resume: PlaybackSnapshot, discard: boolean) => {
    preparePlayback(resume);
    videoRef.current?.pause();
    setWaiting(false);
    setError(t("player.playbackError"));
    if (discard) void discardPlaybackAction(mediaId, episode).catch(() => undefined);
  });

  // Ogni sorgente ha il suo loader e i suoi timer. La posizione sopravvive al cambio di loader.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    // Un aggiornamento della scheda durante la visione non deve riavviare il video.
    const { startAt, t } = readPlaybackSetup();
    const upcoming = takeStart(window.location.pathname);
    if (upcoming) {
      continued.current = true;
      video.volume = upcoming.volume;
      video.muted = upcoming.muted;
    }
    const position = seekTarget.current ?? resumeOnLoad.current?.time ?? startAt;
    let firstMetadata = true;
    const useHls = Hls.isSupported();
    const onMeta = () => {
      const desired = resumeOnLoad.current;
      if (!firstMetadata && !desired) return;
      firstMetadata = false;
      const target = seekTarget.current ?? desired?.time ?? position;
      if (target > 0 || seekTarget.current !== null) applyInitialSeek(target);
      resumeOnLoad.current = null;
      changingStream.current = false;
      if (desired) {
        video.defaultPlaybackRate = desired.speed;
        video.playbackRate = desired.speed;
        if (desired.playing) video.play().catch(() => undefined);
        else video.pause();
      } else if (!useHls && (continued.current || autoplayRef.current)) {
        video.play().catch(() => undefined);
      }
    };
    video.addEventListener("loadedmetadata", onMeta);

    if (!useHls) {
      const lifetime = new AbortController();
      let nativePending = false;
      const onError = () => {
        report("native");
        if (!video.canPlayType("application/vnd.apple.mpegurl")) {
          setError(t("player.hlsUnsupported"));
          return;
        }
        if (nativePending) return;
        const current = recovery.current ??= newIncident(captureForRecovery());
        if (current.refreshed) {
          report("exhausted");
          blockAfterFailure(current.snapshot, true);
          return;
        }
        nativePending = true;
        current.refreshed = true;
        report("refresh");
        void refreshAfterFailure(current.snapshot, lifetime.signal).then((installed) => {
          if (!installed && !lifetime.signal.aborted) {
            report("refreshFailed");
            blockAfterFailure(current.snapshot, true);
          }
        });
      };
      const onReady = () => {
        if (!recovery.current || nativePending) return;
        recovery.current = null;
        report("recovered");
      };
      video.addEventListener("error", onError);
      video.addEventListener("canplay", onReady);
      video.src = src;
      return () => {
        lifetime.abort();
        video.removeEventListener("error", onError);
        video.removeEventListener("canplay", onReady);
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeAttribute("src");
        video.load();
      };
    }

    const hls = new Hls({
      startPosition: position > 0 ? position : -1,
      ...HLS_LOAD_POLICIES,
      // Il refresh deve rileggere i segmenti anche quando il provider restituisce lo stesso URL.
      ...(recovery.current?.refreshed && {
        xhrSetup(xhr) { xhr.setRequestHeader("Cache-Control", "no-cache"); },
      }),
      lowLatencyMode: false,
      maxBufferLength: 30,
      maxMaxBufferLength: 90,
      maxBufferHole: 0.5,
      backBufferLength: 90,
    });
    hlsRef.current = hls;
    hls.on(Hls.Events.FRAG_BUFFERED, syncBuffer);
    hls.on(Hls.Events.BUFFER_FLUSHED, syncBuffer);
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
      if (!resumeOnLoad.current && (continued.current || autoplayRef.current)) video.play().catch(() => undefined);
    });
    const cleanRecovery = bindHlsRecovery({
      hls, video, src, incident: recovery, report, prepare: preparePlayback,
      capture: () => captureForRecovery(),
      refresh: (snapshot, signal) => refreshAfterFailure(snapshot, signal),
      block: (snapshot, discard) => blockAfterFailure(snapshot, discard),
    });
    hls.loadSource(src);
    hls.attachMedia(video);
    return () => {
      cleanRecovery();
      video.removeEventListener("loadedmetadata", onMeta);
      hls.destroy();
      hlsRef.current = null;
    };
  }, [src, stream, preferredQuality, report, preparePlayback, syncBuffer, takeStart]);

  // Stato dei controlli dal <video>.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      setPlaying(!video.paused);
      setTime(seekTarget.current ?? video.currentTime);
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      setVolume(video.volume);
      setMuted(video.muted);
      setSpeed(video.playbackRate);
    };
    const updateTime = () => setTime(seekTarget.current ?? video.currentTime);
    const onSeeked = () => {
      const target = seekTarget.current;
      if (video.seeking || (target !== null && Math.abs(video.currentTime - target) > 0.1)) return;
      seekTarget.current = null;
      updateTime();
    };
    video.addEventListener("timeupdate", updateTime);
    video.addEventListener("seeked", onSeeked);
    const events = ["play", "pause", "durationchange", "volumechange", "ratechange", "loadedmetadata"];
    for (const e of events) video.addEventListener(e, sync);
    const bufferEvents = ["progress", "playing", "seeked", "loadstart", "durationchange"];
    for (const event of bufferEvents) video.addEventListener(event, syncBuffer);
    const busy = () => setWaiting(true);
    const ready = () => setWaiting(false);
    const busyEvents = ["loadstart", "waiting", "seeking"];
    const readyEvents = ["canplay", "playing", "seeked", "error"];
    for (const e of busyEvents) video.addEventListener(e, busy);
    for (const e of readyEvents) video.addEventListener(e, ready);
    const onFs = () => setFullscreen(!!document.fullscreenElement && document.fullscreenElement === getHost());
    onFs();
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      for (const e of busyEvents) video.removeEventListener(e, busy);
      for (const e of readyEvents) video.removeEventListener(e, ready);
      video.removeEventListener("timeupdate", updateTime);
      video.removeEventListener("seeked", onSeeked);
      for (const e of events) video.removeEventListener(e, sync);
      for (const event of bufferEvents) video.removeEventListener(event, syncBuffer);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [syncBuffer, getHost]);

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
    let lastFlushed = -1;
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
    const save = async (flush = false, advance = false, departing = false) => {
      if (changingStream.current && !advance) return true;
      const pos = Math.floor(video.currentTime);
      const seconds = Math.floor(watched);
      if (!advance && ((advancing && !departing) || pos <= 0 || (pos === lastSent && seconds === 0 && !flush))) return true;
      // Pausa, fine e smontaggio possono segnalare la stessa posizione.
      if (flush && !advance && pos === lastFlushed && seconds === 0) return true;
      lastFlushed = flush ? pos : -1;
      lastSent = pos;
      const total = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;
      watched -= seconds;
      try {
        const { queued, title } = await saveProgressAction(mediaId, episode, pos, total, seconds, flush, advance);
        if (title) previewStore?.setTitle(anilistId, title);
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
        if (lastSent === pos) lastSent = lastFlushed = -1;
        watched += seconds;
        if (!disposed) {
          addNotice(saveFailed);
          report("progress");
        }
        return false;
      }
    };
    const navigate = async (direction: "previous" | "next") => {
      const next = direction === "next";
      const href = next ? nextHref : previousHref;
      if (!href || advancing) return;
      advancing = true;
      video.pause();
      const saved = await save(true, next, true);
      if (disposed) return;
      if (saved) {
        if (next && document.fullscreenElement && document.fullscreenElement === getHost()) {
          setStart({ href, muted: video.muted, volume: video.volume });
        }
        router.push(href, { scroll: false });
        return;
      }
      advancing = false;
      addNotice(saveFailed);
    };
    navigateEpisode.current = (direction) => { void navigate(direction); };
    const timer = setInterval(() => {
      if (!video.paused) void save();
      if (!prefetched && nextEpisode && video.duration > 0 && video.currentTime / video.duration >= PREFETCH_AT) {
        prefetched = true;
        void prefetchNextAction(mediaId, nextEpisode).catch(() => { /* Prefetch facoltativo. */ });
      }
    }, SAVE_EVERY_MS);
    const onPause = () => { if (!video.ended) void save(true); };
    const onLeave = () => { void save(true); };
    const onEnded = () => {
      if (nextHref && autoplayNextRef.current) void navigate("next");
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
      navigateEpisode.current = null;
      window.removeEventListener("pagehide", onLeave);
      clearInterval(timer);
      video.removeEventListener("timeupdate", onTick);
      video.removeEventListener("seeking", onJump);
      video.removeEventListener("seeked", onJump);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
    };
  }, [mediaId, anilistId, episode, nextEpisode, nextHref, previousHref, router, saveFailed, saveQueued, addNotice, report, previewStore, getHost, setStart]);

  // Auto skip: usa l'intervallo reale della sigla; senza, ricade sul secondo salvato + 85 s.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !autoSkip || openingStart === null || openingEnd === null) return;
    const onTime = () => {
      if (openingSkipped.current || changingStream.current || video.seeking || seekTarget.current !== null) return;
      const pos = video.currentTime;
      if (pos >= openingStart && pos < openingEnd - 1) {
        openingSkipped.current = true;
        seekTo(openingEnd, false);
        addNotice(t("player.openingSkipped"));
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [autoSkip, openingStart, openingEnd, seekTo, t, addNotice]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || error) return;
    if (v.paused) v.play().catch(() => undefined);
    else v.pause();
  }, [error]);
  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current;
    if (!v) return;
    seekTo((seekTarget.current ?? v.currentTime) + delta);
  }, [seekTo]);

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
    const host = getHost();
    if (!host) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void host.requestFullscreen().catch(() => {
      addNotice(t("player.fullscreenUnavailable"));
      report("fullscreen");
    });
  }, [getHost, t, addNotice, report]);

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
    const pressed = new Set<string>();
    const onPlayKey = (event: KeyboardEvent) => {
      if (event.key !== " " && event.key.toLowerCase() !== "k") return;
      if (event.type === "keyup") {
        if (!pressed.delete(event.code || event.key)) return;
      } else {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
        if (menuOpen || event.target instanceof Element && event.target.closest('[role="dialog"], [role="menu"]')) return;
        pressed.add(event.code || event.key);
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "keydown" && !event.repeat) {
        wake();
        togglePlay();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Node && box?.contains(e.target)) wake();
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.target instanceof Element && e.target.closest('[role="dialog"], [role="menu"], [role="tablist"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        if (!(e.target instanceof HTMLInputElement && e.target.dataset.seekTimeline !== undefined
          && (e.key === "ArrowLeft" || e.key === "ArrowRight"))) return;
      }
      const v = videoRef.current;
      if (!v) return;
      const actions: Record<string, () => void> = {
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
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onPlayKey, true);
    window.addEventListener("keyup", onPlayKey, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onPlayKey, true);
      window.removeEventListener("keyup", onPlayKey, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [box, menuOpen, togglePlay, seekBy, changeVolume, toggleMute, toggleFullscreen, togglePip, wake]);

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
        data-watch-video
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
        onClickCapture={(event) => {
          if (event.detail === 0 || !(event.target instanceof Element)) return;
          const button = event.target.closest("button");
          if (button === document.activeElement) button?.blur();
        }}
      >
        <video
          ref={videoRef}
          playsInline
          data-testid="player"
          className="aspect-video w-full bg-black group-[:fullscreen]/watch:h-full group-[:fullscreen]/watch:object-contain"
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
            error ? "z-20" : hiddenWhenIdle,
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
              {duration > 0 && stream.intro && <span className="absolute inset-y-0 rounded-full bg-success" style={segment(stream.intro)} data-testid="marker-intro" />}
              {duration > 0 && stream.outro && <span className="absolute inset-y-0 rounded-full bg-rank-gold" style={segment(stream.outro)} data-testid="marker-outro" />}
            </div>
            <input
              type="range"
              data-seek-timeline
              aria-label={t("player.position")}
              min={0}
              max={duration || 0}
              step={1}
              value={Math.min(time, duration || 0)}
              onChange={(e) => seekTo(Number(e.target.value))}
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
            <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-0.5">
              <div role="group" aria-label={t("player.episodeNavigation")} className="flex items-center gap-0.5">
                <Button type="button" variant="ghost" size="sm" className={EPISODE_CTL} disabled={!previousHref}
                  onClick={() => navigateEpisode.current?.("previous")} aria-label={t("player.previous")}
                  title={previousHref ? t("player.episodeShort", { n: episode - 1 }) : undefined}>
                  {t("player.previousShort")}
                  <SkipBack aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="sm" className={EPISODE_CTL} disabled={!nextHref}
                  onClick={() => navigateEpisode.current?.("next")} aria-label={t("player.next")}
                  title={nextEpisode ? t("player.episodeShort", { n: nextEpisode }) : undefined}>
                  {t("player.nextShort")}
                  <SkipForward aria-hidden />
                </Button>
              </div>
              <Button variant="ghost" size="icon-sm" className={cn(CTL, "relative")} onClick={() => seekBy(-SEEK_STEP)} aria-label={t("player.backStep", { n: SEEK_STEP })}>
                <Undo2 aria-hidden className="-translate-y-0.5" />
                <span aria-hidden className="absolute right-1 bottom-1 rounded bg-black px-0.5 text-micro leading-none">{SEEK_STEP}</span>
              </Button>
              <Button variant="ghost" size="icon-sm" className={cn(CTL, "relative")} onClick={() => seekBy(SEEK_STEP)} aria-label={t("player.forwardStep", { n: SEEK_STEP })}>
                <Redo2 aria-hidden className="-translate-y-0.5" />
                <span aria-hidden className="absolute bottom-1 left-1 rounded bg-black px-0.5 text-micro leading-none">{SEEK_STEP}</span>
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
