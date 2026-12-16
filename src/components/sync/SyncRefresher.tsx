"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { takeProgressSaved } from "@/lib/progress-saved";

const POLL_MS = 3_000;

/**
 * Quando arrivano dati da un altro dispositivo (SPEC §18) ricarica i dati
 * della pagina, così watchlist, "continua a guardare" e notifiche si
 * aggiornano da soli entro pochi secondi. Chiede solo /api/sync/version su
 * localhost. Nel player no: ricaricare interromperebbe la riproduzione.
 */
export function SyncRefresher() {
  const router = useRouter();
  const pathname = usePathname();
  const last = useRef<number | null>(null);
  const previousPath = useRef(pathname);

  // Task 008: lasciando un episodio dopo aver salvato il progresso, la pagina nuova
  // (magari presa dalla cache del router) si ricarica: "Continua a guardare" aggiornato.
  useEffect(() => {
    const leftPlayer = previousPath.current.startsWith("/watch/") && previousPath.current !== pathname;
    previousPath.current = pathname;
    if (leftPlayer && takeProgressSaved()) router.refresh();
  }, [pathname, router]);

  useEffect(() => {
    if (pathname.startsWith("/watch/")) return;
    let stopped = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/sync/version", { cache: "no-store" });
        if (!res.ok) return;
        const data: unknown = await res.json();
        const v = typeof data === "object" && data !== null && "v" in data && typeof data.v === "number" ? data.v : null;
        if (v === null || stopped) return;
        if (last.current !== null && v !== last.current) router.refresh();
        last.current = v;
      } catch {
        // server momentaneamente non raggiungibile: si riprova al prossimo giro
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pathname, router]);

  return null;
}
