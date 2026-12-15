import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { getDb, type Db } from "../db/client";
import { sessions } from "../db/schema";
import { DAY, isoIn, nowIso } from "../time";
import { getUserById, type User } from "./users";

/**
 * Sessioni locali (SPEC §18). Il browser riceve un cookie di sessione httpOnly
 * (senza scadenza: sparisce alla chiusura del browser); il DB conserva solo lo
 * SHA-256 del token. Le sessioni non si sincronizzano.
 */
export const SESSION_COOKIE = "anistream_session";

/** Limite lato server, oltre il quale la sessione non vale più anche a browser aperto. */
const SESSION_MAX_AGE_MS = 30 * DAY;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function createSession(userId: string, db: Db = getDb()): string {
  const token = randomBytes(32).toString("base64url");
  db.insert(sessions).values({ id: hashToken(token), userId, createdAt: nowIso(), expiresAt: isoIn(SESSION_MAX_AGE_MS) }).run();
  return token;
}

export function userForSession(token: string | undefined, db: Db = getDb()): User | null {
  if (!token || token.length > 200) return null;
  const row = db
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, nowIso())))
    .get();
  return row ? (getUserById(row.userId, db) ?? null) : null;
}

export function deleteSession(token: string | undefined, db: Db = getDb()): void {
  if (token) db.delete(sessions).where(eq(sessions.id, hashToken(token))).run();
}

export function purgeExpiredSessions(db: Db = getDb()): void {
  db.delete(sessions).where(lte(sessions.expiresAt, nowIso())).run();
}
