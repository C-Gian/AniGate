"use server";

import { ErrorDetails } from "hls.js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { clearAppLog, logProblem } from "@/server/log";
import { getMediaById } from "@/server/media";

const EVENTS = {
  hls: "Errore HLS",
  native: "Errore del video",
  subtitles: "Sottotitoli non caricati",
  progress: "Progresso non salvato",
  queued: "Scrittura rimasta in coda",
  preferences: "Preferenza non salvata",
  totally: "To:Tally non raggiungibile",
  pip: "Picture-in-picture non disponibile",
  fullscreen: "Schermo intero non disponibile",
  source: "Cambio sorgente non riuscito",
  retry: "Tentativo manuale di recupero",
  networkRetry: "Nuovo tentativo di caricamento HLS",
  mediaRecovery: "Recupero del decoder HLS",
  audioRecovery: "Recupero HLS con codec audio alternativo",
  refresh: "Aggiornamento della sorgente HLS",
  refreshFailed: "Aggiornamento della sorgente HLS fallito",
  recovered: "Riproduzione ripristinata dopo un errore",
  exhausted: "Tentativi di recupero esauriti",
} as const;
const REPORT = z.object({
  event: z.enum(Object.keys(EVENTS) as (keyof typeof EVENTS)[]),
  mediaId: z.number().int().positive(),
  episode: z.number().int().positive(),
  position: z.number().int().min(0).max(1_000_000).optional(),
  status: z.number().int().min(0).max(599).optional(),
  detail: z.enum(ErrorDetails).optional(),
  server: z.number().int().positive().max(100).optional(),
  attempt: z.number().int().positive().max(10).optional(),
  fatal: z.boolean().optional(),
});

type LogLimit = typeof globalThis & { __anigatePlayerReportTimes?: Map<string, number[]> };
const WINDOW_MS = 60_000;

function acceptReport(userId: string): boolean {
  const holder = globalThis as LogLimit;
  const windows = holder.__anigatePlayerReportTimes ??= new Map<string, number[]>();
  const now = Date.now();
  for (const [id, times] of windows) {
    if (now - times[times.length - 1] >= WINDOW_MS) windows.delete(id);
  }
  const current = (windows.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (current.length >= 30) return false;
  current.push(now);
  windows.set(userId, current);
  return true;
}

export async function reportPlayerProblem(report: z.input<typeof REPORT>): Promise<void> {
  const user = await requireUser();
  if (!acceptReport(user.id)) return;
  const parsed = REPORT.safeParse(report);
  if (!parsed.success) return;
  const { event, mediaId, ...detail } = parsed.data;
  const media = getMediaById(mediaId);
  if (!media) return;
  logProblem("player", EVENTS[event], { anilistId: media.anilistId, ...detail }, {
    source: "client",
    level: event === "exhausted" || event === "refreshFailed" || event === "native" || event === "hls" && detail.fatal ? "error" : "warn",
  });
}

export async function clearAppLogAction(): Promise<void> {
  await requireUser();
  clearAppLog();
  revalidatePath("/settings/logs");
}
