"use client";

import Hls from "hls.js";
import { useEffect, useRef, useState } from "react";

export type PlayerSub = { lang: string; label: string; src: string };

type Props = { src: string; subs: PlayerSub[] };

/** Player HLS interno: carica solo path locali (/api/proxy). */
export function Player({ src, subs }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tryPlay = () => {
      video.play().catch(() => undefined);
    };

    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: false });
      hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) setError(`Riproduzione non riuscita (${data.details}).`);
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      return () => hls.destroy();
    }

    const onError = () => setError("Questo browser non riesce a riprodurre lo stream HLS.");
    video.addEventListener("error", onError);
    video.addEventListener("loadedmetadata", tryPlay);
    video.src = src;
    return () => {
      video.removeEventListener("error", onError);
      video.removeEventListener("loadedmetadata", tryPlay);
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);

  return (
    <div className="w-full">
      <video
        ref={videoRef}
        controls
        playsInline
        data-testid="player"
        className="aspect-video w-full bg-black"
      >
        {subs.map((s, i) => (
          <track key={s.src} kind="subtitles" src={s.src} srcLang={s.lang} label={s.label} default={i === 0} />
        ))}
      </video>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
