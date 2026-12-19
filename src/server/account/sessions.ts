import { logProblem, problemContext } from "../log";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import { TOTALLY } from "@/config/totally";
import { getDb, type Db } from "../db/client";
import { sessions } from "../db/schema";
import { isoIn, nowIso } from "../time";
import { forgetAccessToken, logoutRequest, rememberAccessToken, type Caller, type SessionStore } from "../totally/client";
import type { TokenResponse } from "../totally/schemas";
import { decryptSecret, encryptSecret } from "../totally/secret";

/**
 * Sessioni di AniGate legate a un account To:Tally (task 013, blocco C). Il
 * browser riceve un cookie di sessione httpOnly (senza scadenza: sparisce alla
 * chiusura del browser); il DB conserva solo lo SHA-256 del token, l'utente
 * To:Tally e il refresh token cifrato. L'access token sta solo in memoria.
 */
export const SESSION_COOKIE = "anigate_session";

/** Utente collegato: `id` = id dell'utente To:Tally, `sessionId` = riga in `sessions`. */
export type User = { id: string; sessionId: string; email: string; username: string; displayName: string };

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function liveRow(sessionId: string, db: Db = getDb()) {
  return db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, nowIso())))
    .get();
}

/** Refresh token in `sessions`, cifrato; la riga si cancella quando To:Tally lo rifiuta. */
export const sessionStore: SessionStore = {
  readRefreshToken(sessionId) {
    const row = liveRow(sessionId);
    if (!row || row.refreshExpiresAt <= nowIso()) return null;
    return decryptSecret(row.refreshTokenEnc);
  },
  saveRefreshToken(sessionId, refreshToken, refreshExpiresAtUtc) {
    getDb()
      .update(sessions)
      .set({ refreshTokenEnc: encryptSecret(refreshToken), refreshExpiresAt: refreshExpiresAtUtc })
      .where(eq(sessions.id, sessionId))
      .run();
  },
  closeSession(sessionId) {
    forgetAccessToken(sessionId);
    getDb().delete(sessions).where(eq(sessions.id, sessionId)).run();
  },
};

/** Per il client To:Tally: chi chiama. */
export const callerOf = (user: Pick<User, "sessionId">): Caller => ({ sessionId: user.sessionId, store: sessionStore });

/** Nuova sessione dopo un login riuscito su To:Tally; restituisce il token del cookie. */
export function createSession(tokens: TokenResponse, db: Db = getDb()): string {
  const token = randomBytes(32).toString("base64url");
  const id = hashToken(token);
  db.insert(sessions)
    .values({
      id,
      totallyUserId: tokens.user.id,
      email: tokens.user.email,
      displayName: tokens.user.displayName?.trim() || null,
      refreshTokenEnc: encryptSecret(tokens.refreshToken),
      refreshExpiresAt: tokens.refreshExpiresAtUtc,
      createdAt: nowIso(),
      expiresAt: isoIn(TOTALLY.sessionMaxAgeMs),
    })
    .run();
  rememberAccessToken(id, tokens);
  return token;
}

export function userForSession(token: string | undefined, db: Db = getDb()): User | null {
  if (!token || token.length > 200) return null;
  const row = liveRow(hashToken(token), db);
  if (!row || row.refreshExpiresAt <= nowIso()) return null;
  return {
    id: row.totallyUserId,
    sessionId: row.id,
    email: row.email,
    username: row.email,
    displayName: row.displayName || row.email,
  };
}

/** Nome visualizzato aggiornato (profilo To:Tally) nella riga della sessione. */
export function updateSessionDisplayName(sessionId: string, displayName: string, db: Db = getDb()): void {
  db.update(sessions).set({ displayName }).where(eq(sessions.id, sessionId)).run();
}

/** Logout: `POST /auth/logout` su To:Tally (best effort), poi la riga sparisce. */
export async function endSession(token: string | undefined): Promise<void> {
  if (!token) return;
  const sessionId = hashToken(token);
  if (liveRow(sessionId)) {
    try {
      await logoutRequest(callerOf({ sessionId }));
    } catch (error) {
      logProblem("totally", "Logout da To:Tally non riuscito", problemContext(error));
    }
  }
  sessionStore.closeSession(sessionId);
}

export function purgeExpiredSessions(db: Db = getDb()): void {
  const now = nowIso();
  db.delete(sessions).where(lte(sessions.expiresAt, now)).run();
  db.delete(sessions).where(lte(sessions.refreshExpiresAt, now)).run();
}

export function isLiveSession(sessionId: string): boolean {
  const row = liveRow(sessionId);
  return !!row && row.refreshExpiresAt > nowIso();
}

/** Una sessione valida qualsiasi dell'utente (job della coda di uscita), o null. */
export function anySessionOf(userId: string, db: Db = getDb()): string | null {
  const now = nowIso();
  const row = db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.totallyUserId, userId), gt(sessions.expiresAt, now), gt(sessions.refreshExpiresAt, now)))
    .get();
  return row?.id ?? null;
}
