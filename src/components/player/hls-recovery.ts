import Hls, { type ErrorData, type FragBufferedData, type HlsConfig } from "hls.js";
import type { RefObject } from "react";
import type { reportPlayerProblem } from "@/app/_actions/log";

type ReportInput = Parameters<typeof reportPlayerProblem>[0];
export type ReportPlayer = (event: ReportInput["event"], fields?: Partial<Omit<ReportInput, "event" | "mediaId" | "episode" | "position" | "server">>) => void;
export type PlaybackSnapshot = { time: number; playing: boolean; speed: number };
type Incident = {
  snapshot: PlaybackSnapshot;
  target: number;
  networkAttempts: number;
  mediaAttempts: number;
  refreshed: boolean;
};

const NETWORK_RETRY_DELAYS = [750, 1_500, 3_000];
const NETWORK_WATCHDOG_MS = 26_000;
const MEDIA_WATCHDOG_MS = 15_000;
const loaderRetry = { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1_000 };
const playlistPolicy = { default: {
  maxTimeToFirstByteMs: 10_000, maxLoadTimeMs: 20_000, timeoutRetry: loaderRetry, errorRetry: loaderRetry,
} };

// hls.js usa un tentativo breve prima dei tentativi applicativi e del refresh.
export const HLS_LOAD_POLICIES = {
  manifestLoadPolicy: playlistPolicy,
  playlistLoadPolicy: playlistPolicy,
  fragLoadPolicy: { default: {
    maxTimeToFirstByteMs: 12_000, maxLoadTimeMs: 45_000, timeoutRetry: loaderRetry, errorRetry: loaderRetry,
  } },
} satisfies Partial<HlsConfig>;

export function newIncident(snapshot: PlaybackSnapshot, target = snapshot.time): Incident {
  return { snapshot, target, networkAttempts: 0, mediaAttempts: 0, refreshed: false };
}

type RecoveryOptions = {
  hls: Hls;
  video: HTMLVideoElement;
  src: string;
  incident: RefObject<Incident | null>;
  capture: () => PlaybackSnapshot;
  prepare: (snapshot: PlaybackSnapshot) => void;
  refresh: (snapshot: PlaybackSnapshot, signal: AbortSignal) => Promise<boolean>;
  block: (snapshot: PlaybackSnapshot, discard: boolean) => void;
  report: ReportPlayer;
};

export function bindHlsRecovery({ hls, video, src, incident, capture, prepare, refresh, block, report }: RecoveryOptions): () => void {
  const lifecycle = new AbortController();
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let refreshing = false;
  let blocked = false;

  const clearTimers = () => {
    clearTimeout(retryTimer);
    clearTimeout(watchdog);
    retryTimer = undefined;
    watchdog = undefined;
  };
  const giveUp = (current: Incident) => {
    blocked = true;
    clearTimers();
    report("exhausted");
    block(current.snapshot, current.refreshed);
  };
  const refreshSource = async (current: Incident) => {
    if (current.refreshed) {
      giveUp(current);
      return;
    }
    current.refreshed = true;
    refreshing = true;
    report("refresh");
    const installed = await refresh(current.snapshot, lifecycle.signal);
    if (lifecycle.signal.aborted) return;
    if (!installed) {
      report("refreshFailed");
      giveUp(current);
    }
  };
  const schedule = (delay: number, run: () => void) => {
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      run();
    }, delay);
  };
  const recoverMedia = (current: Incident) => {
    const attempt = ++current.mediaAttempts;
    if (attempt > 2) {
      giveUp(current);
      return;
    }
    schedule(0, () => {
      report(attempt === 1 ? "mediaRecovery" : "audioRecovery", { attempt });
      prepare(current.snapshot);
      if (attempt === 2) hls.swapAudioCodec();
      hls.recoverMediaError();
      hls.startLoad(current.snapshot.time);
      watchdog = setTimeout(() => recoverMedia(current), MEDIA_WATCHDOG_MS);
    });
  };
  const recoverNetwork = (current: Incident, data: ErrorData) => {
    const status = data.response?.code;
    const delay = NETWORK_RETRY_DELAYS[current.networkAttempts];
    if (status === 403 || status === 410 || delay === undefined) {
      schedule(0, () => { void refreshSource(current); });
      return;
    }

    const attempt = ++current.networkAttempts;
    schedule(delay, () => {
      report("networkRetry", { status, attempt, detail: data.details });
      if (!hls.levels.length || data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
          data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT || data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR) {
        prepare(current.snapshot);
        hls.config.startPosition = current.snapshot.time;
        hls.loadSource(src);
      } else {
        hls.startLoad(current.snapshot.time, true);
      }
      watchdog = setTimeout(() => recoverNetwork(current, data), NETWORK_WATCHDOG_MS);
    });
  };
  const onError = (_event: typeof Hls.Events.ERROR, data: ErrorData) => {
    report("hls", { status: data.response?.code, detail: data.details, fatal: data.fatal });
    if (!data.fatal || blocked || refreshing || retryTimer !== undefined) return;
    clearTimeout(watchdog);
    const snapshot = capture();
    const fragStart = data.frag?.start;
    const target = fragStart !== undefined && Number.isFinite(fragStart) ? Math.max(fragStart, snapshot.time) : snapshot.time;
    const current = incident.current ??= newIncident(snapshot, target);
    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) recoverNetwork(current, data);
    else if (data.type === Hls.ErrorTypes.MEDIA_ERROR || data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR) recoverMedia(current);
    else giveUp(current);
  };
  const recovered = () => {
    clearTimers();
    incident.current = null;
    report("recovered");
  };
  const onBuffer = (_event: typeof Hls.Events.FRAG_BUFFERED, { frag }: FragBufferedData) => {
    const current = incident.current;
    if (!current || blocked || refreshing || frag.type !== "main") return;
    const end = frag.start + frag.duration;
    if (current.target >= frag.start - 0.1 && current.target < end - 0.05) recovered();
  };
  const onEnded = () => {
    const current = incident.current;
    if (current && !blocked && !refreshing && video.currentTime >= current.target) recovered();
  };

  hls.on(Hls.Events.ERROR, onError);
  hls.on(Hls.Events.FRAG_BUFFERED, onBuffer);
  video.addEventListener("ended", onEnded);
  return () => {
    lifecycle.abort();
    clearTimers();
    hls.off(Hls.Events.ERROR, onError);
    hls.off(Hls.Events.FRAG_BUFFERED, onBuffer);
    video.removeEventListener("ended", onEnded);
  };
}
