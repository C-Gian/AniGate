"use client";

import Hls, { type ErrorData } from "hls.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prefetchNextAction, refreshPlaybackAction, saveProgressAction } from "@/app/_actions";

export type PlayerSub = { lang: string; label: string; src: string };

type Props = {
  mediaId: number;
  episode: number;
  src: string;
  subs: PlayerSub[];
  startAt: number;
  nextHref: string | null;
  nextEpisode: number | null;
};

type Level = { index: number; label: string };

const SAVE_EVERY_MS = 5_000;
const PREFETCH_AT = 0.8;

/** Player HLS interno (SPEC §3.5–3.7). Carica solo path locali /api/proxy. */
export function Player({ mediaId, episode, src, subs, startAt, nextHref, nextEpisode }: Props) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);
  const [lastSaved, setLastSaved] = useState<number | null>(null);

  // Caricamento sorgente, ripresa e recupero da 403/410 (un solo nuovo tentativo, SPEC §8).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let refreshed = false;

    const play = () => {
      video.play().catch(() => undefined);
    };

    if (!Hls.isSupported()) {
      const onError = () => setError("Questo browser non riesce a riprodurre lo stream HLS.");
      const onMeta = () => {
        if (startAt > 0) video.currentTime = startAt;
        play();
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
      setLevels(
        data.levels.map((l, index) => ({ index, label: l.height ? `${l.height}p` : `${Math.round(l.bitrate / 1000)} kbps` })),
      );
      play();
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
  }, [src, startAt, mediaId, episode]);

  // Salvataggio posizione ogni 5s mentre il video avanza, più a pausa e fine.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let lastSent = -1;
    let prefetched = false;
    const save = () => {
      const pos = Math.floor(video.currentTime);
      if (pos <= 0 || pos === lastSent) return;
      lastSent = pos;
      void saveProgressAction(mediaId, episode, pos).then(() => setLastSaved(pos));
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
      if (nextHref) router.push(nextHref);
    };
    video.addEventListener("pause", save);
    video.addEventListener("ended", onEnded);
    return () => {
      clearInterval(timer);
      video.removeEventListener("pause", save);
      video.removeEventListener("ended", onEnded);
    };
  }, [mediaId, episode, nextEpisode, nextHref, router]);

  const changeLevel = (value: number) => {
    setLevel(value);
    if (hlsRef.current) hlsRef.current.currentLevel = value;
  };

  return (
    <div className="space-y-2">
      <video ref={videoRef} controls playsInline data-testid="player" className="aspect-video w-full bg-black">
        {subs.map((s, i) => (
          <track key={s.src} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} default={i === 0} />
        ))}
      </video>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {levels.length > 0 && (
          <label className="flex items-center gap-2">
            Qualità
            <select
              aria-label="Qualità"
              value={level}
              onChange={(e) => changeLevel(Number(e.target.value))}
              className="h-8 rounded-md border bg-transparent px-2"
            >
              <option value={-1}>Auto</option>
              {levels.map((l) => (
                <option key={l.index} value={l.index}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {nextHref && (
          <Link href={nextHref} className="underline">
            Episodio successivo →
          </Link>
        )}
        <span data-testid="progress-status" className="text-muted-foreground">
          {lastSaved !== null ? `Posizione salvata: ${lastSaved}s` : startAt > 0 ? `Ripresa da ${startAt}s` : ""}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
