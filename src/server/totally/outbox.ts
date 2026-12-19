import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { TOTALLY } from "@/config/totally";
import { anySessionOf, callerOf, isLiveSession } from "../account/sessions";
import { getDb } from "../db/client";
import { outbox } from "../db/schema";
import { UpstreamError } from "../http";
import { isoIn, nowIso } from "../time";
import { postWatchTime, putPlayback } from "./api";
import { isTransient, TotallyError, totallyFetch, TotallySessionExpired, type Caller } from "./client";
import { invalidateReadPrefix } from "./read-cache";
import { PlaybackItemSchema, type PlaybackItem } from "./schemas";

/**
 * Coda di uscita verso To:Tally (task 013, blocco G), nella tabella `outbox`.
 *
 * - Posizioni e secondi guardati non partono a ogni salvataggio del player
 *   (ogni 5 s): si accumulano qui e partono a gruppi al massimo ogni 30 s, o
 *   subito alla pausa, al cambio episodio e all'uscita dalla pagina (`flushUser`).
 * - Le scritture fallite per rete, timeout, 5xx o 429 restano in coda e un job
 *   le ritenta con backoff; gli altri 4xx non entrano in coda (errore mostrato
 *   o, per le scritture in background, scartate con un log).
 * - Le posizioni in coda si fondono (vince l'ultima per anime + episodio); i
 *   secondi guardati no: ogni invio ha il suo `eventId`, riusato nei tentativi.
 */

export type OutboxKind = "playback" | "watch-time" | "watchlist" | "watched" | "setting" | "request";
type Who = { id: string; sessionId: string };

/** Distingue il backoff dopo un errore temporaneo dal normale invio a gruppi. */
export function hasWriteRetry(userId: string, kinds: OutboxKind[]): boolean {
  return !!getDb().select({ id: outbox.id }).from(outbox)
    .where(and(eq(outbox.userId, userId), gt(outbox.attempts, 0), inArray(outbox.kind, kinds))).get();
}

const PlaybackPayload = z.object({ items: z.array(PlaybackItemSchema) });
const WatchTimePayload = z.object({ day: z.string(), seconds: z.number().int().min(1), eventId: z.uuid().nullable() });
const WatchlistPayload = z.object({ anilistId: z.number().int().positive(), state: z.string(), automatic: z.boolean().default(false) });
const WatchedPayload = z.object({ anilistId: z.number().int().positive(), episode: z.number().int().min(1), watched: z.boolean().default(true) });
const SettingPayload = z.object({ key: z.string(), value: z.string().nullable() });
const RequestPayload = z.object({ method: z.enum(["PUT", "DELETE", "PATCH", "POST"]), path: z.string().startsWith("/"), body: z.unknown().optional() });

function insert(user: Who, kind: OutboxKind, payload: unknown, delayMs = 0, attempts = 0): void {
  getDb()
    .insert(outbox)
    .values({ sessionId: user.sessionId, userId: user.id, kind, payload: JSON.stringify(payload), attempts, nextAttemptAt: isoIn(delayMs), createdAt: nowIso() })
    .run();
}

/** Scrittura fallita per un errore temporaneo: in coda, primo tentativo tra poco. */
export function enqueue(user: Who, kind: Exclude<OutboxKind, "playback" | "watch-time">, payload: unknown, error?: unknown): void {
  insert(user, kind, payload, retryDelay(1, error), 1);
}

/** Posizione da mandare: si fonde con quelle già in coda per l'utente (vince la più recente). */
export function queuePlayback(user: Who, item: PlaybackItem): void {
  const db = getDb();
  const row = db
    .select()
    .from(outbox)
    .where(and(eq(outbox.userId, user.id), eq(outbox.kind, "playback")))
    .get();
  if (!row) {
    insert(user, "playback", { items: [item] }, TOTALLY.playbackFlushMs);
    return;
  }
  const current = PlaybackPayload.safeParse(JSON.parse(row.payload));
  const items = (current.success ? current.data.items : []).filter(
    (i) => !(i.anilistId === item.anilistId && i.episode === item.episode && i.updatedAtUtc <= item.updatedAtUtc),
  );
  if (!items.some((i) => i.anilistId === item.anilistId && i.episode === item.episode)) items.push(item);
  db.update(outbox).set({ payload: JSON.stringify({ items }), sessionId: user.sessionId }).where(eq(outbox.id, row.id)).run();
}

/** Posizioni ancora in coda per l'utente (più recenti di quelle lette da To:Tally). */
export function pendingPlayback(userId: string): PlaybackItem[] {
  const rows = getDb()
    .select({ payload: outbox.payload })
    .from(outbox)
    .where(and(eq(outbox.userId, userId), eq(outbox.kind, "playback")))
    .all();
  return rows.flatMap((r) => {
    const parsed = PlaybackPayload.safeParse(JSON.parse(r.payload));
    return parsed.success ? parsed.data.items : [];
  });
}

/** Secondi guardati: si sommano a un invio non ancora partito dello stesso giorno (max 3600 per invio). */
export function queueWatchSeconds(user: Who, day: string, seconds: number): void {
  let left = Math.round(seconds);
  const db = getDb();
  while (left > 0) {
    const open = db
      .select()
      .from(outbox)
      .where(and(eq(outbox.userId, user.id), eq(outbox.kind, "watch-time"), eq(outbox.attempts, 0)))
      .all()
      .map((r) => ({ row: r, p: WatchTimePayload.safeParse(JSON.parse(r.payload)) }))
      .find(({ p }) => p.success && p.data.day === day && p.data.eventId === null && p.data.seconds < TOTALLY.maxWatchSecondsPerEvent);
    if (open?.p.success) {
      const add = Math.min(left, TOTALLY.maxWatchSecondsPerEvent - open.p.data.seconds);
      db.update(outbox).set({ payload: JSON.stringify({ ...open.p.data, seconds: open.p.data.seconds + add }) }).where(eq(outbox.id, open.row.id)).run();
      left -= add;
    } else {
      const add = Math.min(left, TOTALLY.maxWatchSecondsPerEvent);
      insert(user, "watch-time", { day, seconds: add, eventId: null }, TOTALLY.watchTimeFlushMs);
      left -= add;
    }
  }
}

/** Secondi guardati ancora in coda, per giorno (per il calendario). */
export function pendingWatchSeconds(userId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of getDb().select({ payload: outbox.payload }).from(outbox).where(and(eq(outbox.userId, userId), eq(outbox.kind, "watch-time"))).all()) {
    const p = WatchTimePayload.safeParse(JSON.parse(r.payload));
    if (p.success) out.set(p.data.day, (out.get(p.data.day) ?? 0) + p.data.seconds);
  }
  return out;
}

/** Backoff: 30 s, 1, 2, 4… minuti, al massimo 30 minuti; con `Retry-After` vale quello. */
function retryDelay(attempts: number, error?: unknown): number {
  if (error instanceof TotallyError && error.retryAfterMs !== undefined) return Math.max(error.retryAfterMs, 1_000);
  return Math.min(30 * 60_000, 30_000 * 2 ** Math.max(0, attempts - 1));
}

async function send(caller: Caller, user: Who, kind: string, raw: string, rowId: number): Promise<void> {
  const payload: unknown = JSON.parse(raw);
  switch (kind) {
    case "playback":
      await putPlayback(caller, PlaybackPayload.parse(payload).items.map((i) => ({ ...i, updatedAtUtc: notFuture(i.updatedAtUtc), watchedAtUtc: i.watchedAtUtc && notFuture(i.watchedAtUtc) })));
      return;
    case "watch-time": {
      const p = WatchTimePayload.parse(payload);
      let eventId = p.eventId;
      if (!eventId) {
        // L'eventId si salva prima dell'invio: i tentativi successivi lo riusano.
        eventId = randomUUID();
        getDb().update(outbox).set({ payload: JSON.stringify({ ...p, eventId }) }).where(eq(outbox.id, rowId)).run();
      }
      await postWatchTime(caller, eventId, p.day, p.seconds);
      return;
    }
    case "watchlist": {
      const p = WatchlistPayload.parse(payload);
      const { applyWatchlistState } = await import("../watchlist");
      await applyWatchlistState(caller, user, p.anilistId, p.state, p.automatic);
      return;
    }
    case "watched": {
      const p = WatchedPayload.parse(payload);
      const { markEpisodeWatched } = await import("../watchlist");
      await markEpisodeWatched(caller, user, p.anilistId, p.episode, p.watched);
      return;
    }
    case "setting": {
      const p = SettingPayload.parse(payload);
      const { writeSetting } = await import("../user-settings");
      await writeSetting(caller, p.key, p.value);
      return;
    }
    case "request": {
      const p = RequestPayload.parse(payload);
      await totallyFetch(caller, p.path, { method: p.method, body: p.body });
      return;
    }
    default:
      throw new Error(`voce di coda sconosciuta: ${kind}`);
  }
}

/** To:Tally rifiuta date oltre 5 minuti nel futuro: mai oltre l'ora attuale. */
function notFuture(iso: string): string {
  const now = nowIso();
  return iso > now ? now : iso;
}

type Busy = { __anigateOutboxBusy?: Set<number> };
const busy = () => ((globalThis as typeof globalThis & Busy).__anigateOutboxBusy ??= new Set());

/** Una voce alla volta: job e invio immediato non la mandano mai insieme. */
async function processRow(row: typeof outbox.$inferSelect): Promise<void> {
  if (busy().has(row.id)) return;
  busy().add(row.id);
  try {
    // Riletta: nel frattempo può essere stata inviata o aggiornata (eventId, posizioni fuse).
    const fresh = getDb().select().from(outbox).where(eq(outbox.id, row.id)).get();
    if (fresh) await processFresh(fresh, row.sessionId);
  } finally {
    busy().delete(row.id);
  }
}

async function processFresh(row: typeof outbox.$inferSelect, preferredSession: string): Promise<void> {
  const db = getDb();
  const sessionId = isLiveSession(preferredSession) ? preferredSession : isLiveSession(row.sessionId) ? row.sessionId : anySessionOf(row.userId);
  if (!sessionId) {
    if (Date.parse(row.createdAt) < Date.now() - TOTALLY.outboxMaxAgeMs) {
      console.warn(`[outbox] scartata la voce ${row.id} (${row.kind}): nessuna sessione To:Tally da ${row.createdAt}`);
      db.delete(outbox).where(eq(outbox.id, row.id)).run();
    } else {
      db.update(outbox).set({ nextAttemptAt: isoIn(5 * 60_000) }).where(eq(outbox.id, row.id)).run();
    }
    return;
  }
  const user = { id: row.userId, sessionId };
  const attempt = row.attempts + 1;
  const started = Date.now();
  // Task 014: una riga per tentativo (n, esito, durata); le richieste HTTP hanno già la loro.
  const log = (outcome: string) => console.warn(`[outbox] voce ${row.id} (${row.kind}) tentativo ${attempt} → ${outcome} (${Date.now() - started} ms)`);
  try {
    await send(callerOf(user), user, row.kind, row.payload, row.id);
    if (row.kind === "playback") {
      const { rememberSentPlayback } = await import("../progress");
      rememberSentPlayback(user, PlaybackPayload.parse(JSON.parse(row.payload)).items);
      // Durante l'invio la riga può aver ricevuto una posizione più recente.
      db.delete(outbox).where(and(eq(outbox.id, row.id), eq(outbox.payload, row.payload))).run();
    } else {
      db.delete(outbox).where(eq(outbox.id, row.id)).run();
    }
    log("inviata");
    if (row.kind === "watch-time") invalidateReadPrefix(user, "watch-time:");
  } catch (error) {
    if (error instanceof TotallySessionExpired) {
      log("sessione scaduta, si riprova tra 60 s");
      db.update(outbox).set({ nextAttemptAt: isoIn(60_000) }).where(eq(outbox.id, row.id)).run();
      return;
    }
    if (isTransient(error) || (error instanceof UpstreamError && error.kind !== "invalid" && (error.status === undefined || error.status === 429 || error.status >= 500))) {
      const delay = retryDelay(attempt, error);
      log(`${error instanceof Error ? error.message : String(error)}, nuovo tentativo tra ${Math.round(delay / 1000)} s`);
      db.update(outbox).set({ attempts: attempt, nextAttemptAt: isoIn(delay) }).where(eq(outbox.id, row.id)).run();
      return;
    }
    // 4xx (es. 400 per data futura o episodio non uscito): non si ritenta, si scarta e si registra.
    log(`scartata: ${error instanceof Error ? error.message : String(error)}`);
    db.delete(outbox).where(eq(outbox.id, row.id)).run();
  }
}

type Running = { __anigateOutboxRunning?: boolean };

/** Giro del job: tutte le voci arrivate al loro momento, le più vecchie prima. */
export async function processOutbox(): Promise<void> {
  const holder = globalThis as typeof globalThis & Running;
  if (holder.__anigateOutboxRunning) return;
  holder.__anigateOutboxRunning = true;
  try {
    const due = getDb().select().from(outbox).where(lte(outbox.nextAttemptAt, nowIso())).orderBy(asc(outbox.id)).limit(50).all();
    for (const row of due) await processRow(row);
  } finally {
    holder.__anigateOutboxRunning = false;
  }
}

/** Invio immediato di posizioni e secondi dell'utente (pausa, cambio episodio, uscita). */
export async function flushUser(user: Who): Promise<void> {
  const rows = getDb()
    .select()
    .from(outbox)
    .where(eq(outbox.userId, user.id))
    .orderBy(asc(outbox.id))
    .all()
    .filter((r) => (r.kind === "playback" || r.kind === "watch-time") && r.attempts === 0);
  for (const row of rows) await processRow({ ...row, sessionId: user.sessionId });
}
