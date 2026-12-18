import { cache } from "react";
import { TOTALLY } from "@/config/totally";
import { kvDelete, kvDeletePrefix, kvGet, kvSet } from "../cache";
import { nowIso } from "../time";
import { isTransient } from "./client";

/**
 * Letture da To:Tally in cache breve, per utente (task 013, blocchi F e G).
 * Dato fresco (entro `ttlMs`): subito. Scaduto: si rilegge; se To:Tally non è
 * raggiungibile (rete, timeout, 5xx, 429) si usa l'ultima lettura riuscita
 * (tenuta 7 giorni) e la pagina mostra "To:Tally non raggiungibile, dati di
 * HH:MM". Senza nessuna lettura riuscita l'errore arriva alla pagina.
 */

type Entry<T> = { at: string; value: T };

const readKey = (userId: string, key: string) => `totally:read:${userId}:${key}`;

/** Ora della lettura più vecchia servita "scaduta" in questa richiesta (React `cache`: una per richiesta). */
const staleMark = cache((): { at: string | null } => ({ at: null }));

export async function cachedRead<T>(user: { id: string }, key: string, load: () => Promise<T>, ttlMs: number = TOTALLY.readTtlMs): Promise<T> {
  const k = readKey(user.id, key);
  const hit = kvGet<Entry<T>>(k);
  if (hit && Date.now() - Date.parse(hit.at) < ttlMs) return hit.value;
  try {
    const value = await load();
    kvSet(k, { at: nowIso(), value }, TOTALLY.staleKeepMs);
    return value;
  } catch (error) {
    if (!hit || !isTransient(error)) throw error;
    const mark = staleMark();
    if (!mark.at || hit.at < mark.at) mark.at = hit.at;
    return hit.value;
  }
}

/** Valore in cache (anche scaduto) senza rete, per aggiornarlo dopo una scrittura. */
export function peekRead<T>(user: { id: string }, key: string): T | undefined {
  return kvGet<Entry<T>>(readKey(user.id, key))?.value;
}

/** Scrive in cache un valore appena scritto su To:Tally (resta "fresco" per il TTL). */
export function putRead<T>(user: { id: string }, key: string, value: T): void {
  kvSet(readKey(user.id, key), { at: nowIso(), value }, TOTALLY.staleKeepMs);
}

export function invalidateRead(user: { id: string }, key: string): void {
  kvDelete(readKey(user.id, key));
}

export function invalidateReadPrefix(user: { id: string }, prefix: string): void {
  kvDeletePrefix(readKey(user.id, prefix));
}

/** Se in questa richiesta si sono mostrati dati vecchi: l'ora (ISO) dell'ultima lettura riuscita. */
export function staleSince(): string | null {
  return staleMark().at;
}
