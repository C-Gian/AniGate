import { and, desc, eq, gt, isNull, lt, notInArray, sql } from "drizzle-orm";
import { getDb, type Db } from "./db/client";
import { appLog } from "./db/schema";
import { DAY } from "./time";

type LogRow = typeof appLog.$inferSelect;
export type LogArea = LogRow["area"];
export type LogLevel = LogRow["level"];
export const LOG_AREAS = ["player", "totally", "proxy", "anilist", "provider", "jobs"] as const satisfies readonly LogArea[];
export const LOG_LEVELS = ["warn", "error"] as const satisfies readonly LogLevel[];
export const LOG_PAGE_SIZE = 100;
const RETENTION = 7 * DAY;
const MAX_ROWS = 2_000;
const DEDUPE_MS = 30_000;

type Detail = Record<string, string | number | boolean | undefined>;

/** I messaggi di rete possono incorporare URL firmati o credenziali in chiaro. */
export function problemContext(error: unknown): Detail {
  if (typeof error !== "object" || error === null) return {};
  const status = "status" in error && typeof error.status === "number" && Number.isInteger(error.status) && error.status >= 100 && error.status <= 599
    ? error.status : undefined;
  const kind = "kind" in error && typeof error.kind === "string" && ["network", "timeout", "status", "invalid"].includes(error.kind)
    ? error.kind : undefined;
  return { status, kind };
}

/** Per URL esterni registra l'origine e il tipo di file, senza percorso opaco, credenziali, query o frammento. */
export function safeLogUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    const file = /\.(m3u8|ts|m4s|mp4|vtt|srt|png|jpg|webp)$/i.exec(url.pathname)?.[0];
    return file ? `${url.origin}/…${file.toLowerCase()}` : url.origin;
  } catch {
    return undefined;
  }
}

function prune(db: Pick<Db, "delete" | "select">, now: number): void {
  db.delete(appLog).where(lt(appLog.at, new Date(now - RETENTION).toISOString())).run();
  const retained = db.select({ id: appLog.id }).from(appLog).orderBy(desc(appLog.at), desc(appLog.id)).limit(MAX_ROWS);
  db.delete(appLog).where(notInArray(appLog.id, retained)).run();
}

export function pruneAppLog(): void {
  prune(getDb(), Date.now());
}

/** Passare un messaggio statico e soli campi strutturati. Mai corpi o messaggi grezzi. */
export function logProblem(
  area: LogArea,
  message: string,
  fields: Detail = {},
  { level = "warn", source = "server" }: { level?: LogLevel; source?: LogRow["source"] } = {},
): void {
  const json = JSON.stringify(fields);
  const detail = json === "{}" ? null : json;
  const sameFields = { ...fields };
  delete sameFields.position;
  const now = Date.now();
  const at = new Date(now).toISOString();
  const entry = { at, area, message, detail, level, source };
  const writeConsole = (line: string) => {
    if (level === "error") console.error(line);
    else console.warn(line);
  };
  try {
    const added = getDb().transaction((tx) => {
      if (source === "client") {
        const duplicate = tx.select({ id: appLog.id }).from(appLog).where(and(
          eq(appLog.area, area), eq(appLog.message, message), eq(appLog.level, level), eq(appLog.source, source),
          detail === null ? isNull(appLog.detail) : eq(sql<string>`json_remove(${appLog.detail}, '$.position')`, JSON.stringify(sameFields)),
          gt(appLog.at, new Date(now - DEDUPE_MS).toISOString()),
        )).orderBy(desc(appLog.at), desc(appLog.id)).get();
        if (duplicate) {
          tx.update(appLog).set({ at, detail, count: sql`${appLog.count} + 1` }).where(eq(appLog.id, duplicate.id)).run();
          return false;
        }
      }
      tx.insert(appLog).values(entry).run();
      prune(tx, now);
      return true;
    });
    if (!added) return;
  } catch {
    // L'indisponibilità del DB non deve interferire con l'operazione che stiamo registrando.
  }
  writeConsole(`[${area}] ${message}${detail ? ` ${detail}` : ""}`);
}

export function listAppLog({ level, area, page }: { level?: LogLevel; area?: LogArea; page: number }): LogRow[] {
  return getDb().select().from(appLog).where(and(
    gt(appLog.at, new Date(Date.now() - RETENTION).toISOString()),
    level ? eq(appLog.level, level) : undefined,
    area ? eq(appLog.area, area) : undefined,
  )).orderBy(desc(appLog.at), desc(appLog.id)).limit(LOG_PAGE_SIZE + 1).offset((page - 1) * LOG_PAGE_SIZE).all();
}

export function clearAppLog(): void {
  getDb().delete(appLog).run();
}
