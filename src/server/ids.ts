import { createHash } from "node:crypto";

/**
 * UUID per le righe utente (SPEC §18). Le righe con una chiave naturale
 * (utente + anime + episodio, utente + chiave...) usano un UUIDv5 calcolato da
 * quella chiave: due dispositivi che creano "la stessa" riga senza essersi
 * ancora sincronizzati producono lo stesso id, e la sync la unisce invece di
 * duplicarla. Gli anime sono identificati dall'anilist_id, che è uguale su
 * tutti i dispositivi (l'id interno di `media` no).
 */

/** Namespace fisso di AniStream (UUIDv4 generato una volta, non segreto). */
const NAMESPACE = "6f1b8f4e-2a8d-4c55-9d4e-7f0a3c2b9e11";

function uuidBytes(uuid: string): Buffer {
  return Buffer.from(uuid.replace(/-/g, ""), "hex");
}

/** UUID versione 5 (RFC 9562): SHA-1 di namespace + nome. */
export function uuidV5(name: string, namespace = NAMESPACE): string {
  const hash = createHash("sha1").update(uuidBytes(namespace)).update(name, "utf8").digest();
  const b = hash.subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = b.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Nome utente normalizzato: confronto senza maiuscole e spazi ai bordi. */
export const normalizeUsername = (username: string): string => username.trim().toLowerCase();

export const userIdFor = (username: string) => uuidV5(`user:${normalizeUsername(username)}`);
export const watchlistIdFor = (userId: string, anilistId: number) => uuidV5(`watchlist:${userId}:${anilistId}`);
export const progressIdFor = (userId: string, anilistId: number, episode: number) =>
  uuidV5(`progress:${userId}:${anilistId}:${episode}`);
export const notificationIdFor = (userId: string, anilistId: number, episode: number) =>
  uuidV5(`notification:${userId}:${anilistId}:${episode}`);
export const settingIdFor = (userId: string, key: string) => uuidV5(`setting:${userId}:${key}`);
