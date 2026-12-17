import type { Formatters } from "@/i18n/format";
import { getSchedule, scheduleStart } from "./anilist/api";
import type { AiringItem } from "./anilist/types";
import { localDay } from "./progress";

/**
 * Schedule della home (task 009): per ogni giorno le uscite in ordine di
 * popolarità AniList (decrescente; a parità, per ora e id). Al primo
 * caricamento arrivano al browser solo le prime SCHEDULE_BLOCK di ogni giorno;
 * "Load more" chiede le successive SCHEDULE_BLOCK al server, che le legge
 * dallo stesso schedule in cache. AniList non ordina le uscite per
 * popolarità: per ordinarle serve comunque la settimana intera, che però
 * resta sul server.
 */
export const SCHEDULE_BLOCK = 10;
export const SCHEDULE_DAYS = 7;

export type ScheduleItem = {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  episode: number;
  airingAt: string;
  /** Ora locale "HH:mm", su ogni riga. */
  time: string;
};

export function rankByPopularity(items: AiringItem[]): AiringItem[] {
  return [...items].sort(
    (a, b) => (b.popularity ?? -1) - (a.popularity ?? -1) || a.airingAt.localeCompare(b.airingAt) || a.media.anilistId - b.media.anilistId,
  );
}

/** Uscite raggruppate per giorno locale (chiave `YYYY-MM-DD`), ognuna in ordine di popolarità. */
export function groupByDay(items: AiringItem[]): Map<string, AiringItem[]> {
  const out = new Map<string, AiringItem[]>();
  for (const item of items) {
    const key = localDay(new Date(item.airingAt));
    const list = out.get(key);
    if (list) list.push(item);
    else out.set(key, [item]);
  }
  for (const [key, list] of out) out.set(key, rankByPopularity(list));
  return out;
}

export function toScheduleItem(item: AiringItem, f: Formatters): ScheduleItem {
  return {
    anilistId: item.media.anilistId,
    title: item.media.title,
    coverUrl: item.media.coverUrl,
    episode: item.episode,
    airingAt: item.airingAt,
    time: f.time(new Date(item.airingAt)),
  };
}

/** Schedule della settimana da oggi, per giorno (in cache come ogni query AniList). */
export async function weekSchedule(now = new Date()): Promise<{ start: Date; byDay: Map<string, AiringItem[]> }> {
  const start = scheduleStart(now);
  return { start, byDay: groupByDay(await getSchedule(start.getTime(), SCHEDULE_DAYS)) };
}

/** Blocco successivo di un giorno ("Load more"). */
export async function scheduleBlock(day: string, offset: number, f: Formatters, now = new Date()): Promise<{ items: ScheduleItem[]; total: number }> {
  const list = (await weekSchedule(now)).byDay.get(day) ?? [];
  return { items: list.slice(offset, offset + SCHEDULE_BLOCK).map((i) => toScheduleItem(i, f)), total: list.length };
}
