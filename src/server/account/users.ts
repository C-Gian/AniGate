import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "../db/client";
import { users } from "../db/schema";
import { normalizeUsername, userIdFor } from "../ids";
import { notifyLocalChange } from "../sync/signal";
import { stamp } from "../sync/meta";
import { nowIso } from "../time";
import { claimLegacyData } from "./legacy";
import { hashPassword, verifyPassword } from "./password";

/** Account locali e privati (SPEC §2, §18): nessuna funzione community. */

export const UsernameSchema = z
  .string()
  .trim()
  .min(3, "Il nome utente deve avere almeno 3 caratteri.")
  .max(32, "Il nome utente può avere al massimo 32 caratteri.")
  .regex(/^[a-zA-Z0-9._-]+$/, "Nel nome utente usa solo lettere, numeri, punto, trattino e trattino basso.");

export const PasswordSchema = z
  .string()
  .min(8, "La password deve avere almeno 8 caratteri.")
  .max(200, "La password è troppo lunga.");

export type User = { id: string; username: string };

export class AccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountError";
  }
}

function findByUsername(username: string, db: Db) {
  return db
    .select()
    .from(users)
    .where(and(eq(users.username, normalizeUsername(username)), isNull(users.deletedAt)))
    .get();
}

export function countUsers(db: Db = getDb()): number {
  return db.select({ n: sql<number>`count(*)` }).from(users).where(isNull(users.deletedAt)).get()?.n ?? 0;
}

export function getUserById(id: string, db: Db = getDb()): User | undefined {
  const row = db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .get();
  return row;
}

export function listUserIds(db: Db = getDb()): string[] {
  return db.select({ id: users.id }).from(users).where(isNull(users.deletedAt)).all().map((r) => r.id);
}

/**
 * Registra un account. Il nome utente è salvato normalizzato (minuscolo) e
 * determina l'id (UUIDv5), uguale su tutti i dispositivi. Il primo account
 * registrato riceve i dati di prima degli account (tabelle legacy_*).
 */
export async function registerUser(rawUsername: string, password: string, db: Db = getDb()): Promise<User> {
  const username = normalizeUsername(UsernameSchema.parse(rawUsername));
  PasswordSchema.parse(password);
  if (findByUsername(username, db)) throw new AccountError("Nome utente già in uso.");
  const passwordHash = await hashPassword(password);
  const id = userIdFor(username);
  const now = nowIso();
  // better-sqlite3 è sincrono: dentro la transazione si usa la stessa connessione `db`.
  db.transaction(() => {
    db.insert(users)
      .values({ id, username, passwordHash, createdAt: now, ...stamp(db, now) })
      .onConflictDoUpdate({
        // Riattiva un account cancellato (tombstone) con lo stesso nome.
        target: users.id,
        set: { username, passwordHash, createdAt: now, deletedAt: null, ...stamp(db, now) },
      })
      .run();
    claimLegacyData(id, db);
  });
  notifyLocalChange();
  return { id, username };
}

/** Verifica le credenziali. `null` se l'utente non esiste o la password è sbagliata. */
export async function authenticate(rawUsername: string, password: string, db: Db = getDb()): Promise<User | null> {
  const row = findByUsername(rawUsername, db);
  if (!row) return null;
  return (await verifyPassword(password, row.passwordHash)) ? { id: row.id, username: row.username } : null;
}

/** Nome utente e data di iscrizione (profilo, task 006). */
export function getAccountInfo(id: string, db: Db = getDb()): { username: string; createdAt: string } | undefined {
  return db
    .select({ username: users.username, createdAt: users.createdAt })
    .from(users)
    .where(and(eq(users.id, id), isNull(users.deletedAt)))
    .get();
}

/**
 * Cambio password (profilo, task 006): serve la password attuale. Il nuovo
 * hash è una modifica della riga `users` e arriva con la sync agli altri
 * dispositivi, dove la vecchia password non vale più.
 */
export async function changePassword(id: string, currentPassword: string, newPassword: string, db: Db = getDb()): Promise<void> {
  const row = db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))).get();
  if (!row) throw new AccountError("Account inesistente.");
  if (!(await verifyPassword(currentPassword, row.passwordHash))) throw new AccountError("La password attuale non è corretta.");
  PasswordSchema.parse(newPassword);
  const passwordHash = await hashPassword(newPassword);
  db.update(users).set({ passwordHash, ...stamp(db, nowIso()) }).where(eq(users.id, id)).run();
  notifyLocalChange();
}
