import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "../db/client";
import { media, notifications, progress, userSettings, watchlist } from "../db/schema";
import { notificationIdFor, progressIdFor, settingIdFor, watchlistIdFor } from "../ids";
import { mediaSnapshot } from "../media";
import { applyChanges, type ApplyResult } from "../sync/merge";
import { localDeviceId } from "../sync/meta";
import { notifyLocalChange } from "../sync/signal";
import { IsoSchema, MediaSnapshotSchema, type WireRow } from "../sync/wire";
import { nowIso } from "../time";
import { IncomingWatchlistStateSchema, normalizeWatchlistState } from "../watchlist";
import { LEGACY } from "@/lib/legacy-names";

/**
 * Backup JSON dell'account (Impostazioni → Esporta / Importa, SPEC §18).
 * Contiene watchlist, progresso (cronologia e "continua a guardare"),
 * notifiche e preferenze, cancellazioni comprese. Niente password, sessioni,
 * chiavi di sync o cache. L'import unisce con la stessa regola della sync:
 * per ogni riga vince la modifica più recente.
 */
export const BACKUP_FORMAT = "anigate-backup";
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

const Deleted = IsoSchema.nullable();

export const BackupSchema = z.object({
  // Task 010: anche i backup esportati prima del rename.
  format: z.enum([BACKUP_FORMAT, LEGACY.backupFormat]),
  version: z.literal(1),
  exportedAt: IsoSchema,
  username: z.string().max(64),
  watchlist: z.array(
    z.object({ media: MediaSnapshotSchema, state: IncomingWatchlistStateSchema, createdAt: IsoSchema, updatedAt: IsoSchema, deletedAt: Deleted }),
  ),
  progress: z.array(
    z.object({
      media: MediaSnapshotSchema,
      episodeNumber: z.number().int().positive(),
      positionSeconds: z.number().int().min(0).max(1_000_000),
      // Task 006: facoltativi, i backup di prima non li hanno.
      durationSeconds: z.number().int().min(0).max(1_000_000).nullish().transform((v) => v ?? null),
      watchedAt: IsoSchema.nullish().transform((v) => v ?? null),
      updatedAt: IsoSchema,
      deletedAt: Deleted,
    }),
  ),
  notifications: z.array(
    z.object({
      media: MediaSnapshotSchema,
      episodeNumber: z.number().int().positive(),
      airingAt: IsoSchema,
      seen: z.boolean(),
      updatedAt: IsoSchema,
      deletedAt: Deleted,
    }),
  ),
  settings: z.array(
    z.object({ key: z.string().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/), value: z.string().max(4096), updatedAt: IsoSchema, deletedAt: Deleted }),
  ),
});
export type Backup = z.infer<typeof BackupSchema>;

export function exportBackup(userId: string, username: string, db: Db = getDb()): Backup {
  const snap = (m: typeof media.$inferSelect) => MediaSnapshotSchema.parse(mediaSnapshot(m));
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: nowIso(),
    username,
    watchlist: db
      .select({ w: watchlist, m: media })
      .from(watchlist)
      .innerJoin(media, eq(media.id, watchlist.mediaId))
      .where(eq(watchlist.userId, userId))
      .all()
      .flatMap(({ w, m }) => {
        const state = normalizeWatchlistState(w.state);
        return state ? [{ media: snap(m), state, createdAt: w.createdAt, updatedAt: w.updatedAt, deletedAt: w.deletedAt }] : [];
      }),
    progress: db
      .select({ p: progress, m: media })
      .from(progress)
      .innerJoin(media, eq(media.id, progress.mediaId))
      .where(eq(progress.userId, userId))
      .all()
      .map(({ p, m }) => ({ media: snap(m), episodeNumber: p.episodeNumber, positionSeconds: p.positionSeconds, durationSeconds: p.durationSeconds, watchedAt: p.watchedAt, updatedAt: p.updatedAt, deletedAt: p.deletedAt })),
    notifications: db
      .select({ n: notifications, m: media })
      .from(notifications)
      .innerJoin(media, eq(media.id, notifications.mediaId))
      .where(eq(notifications.userId, userId))
      .all()
      .map(({ n, m }) => ({ media: snap(m), episodeNumber: n.episodeNumber, airingAt: n.airingAt, seen: n.seen, updatedAt: n.updatedAt, deletedAt: n.deletedAt })),
    settings: db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .all()
      .map((s) => ({ key: s.key, value: s.value, updatedAt: s.updatedAt, deletedAt: s.deletedAt })),
  };
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

/** Legge e valida un file di backup (forma non valida = errore gestito). */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("Il file non è JSON.");
  }
  const parsed = BackupSchema.safeParse(data);
  if (!parsed.success) throw new BackupError("Il file non è un backup di AniGate valido.");
  return parsed.data;
}

/** Importa nell'account corrente (anche se il backup viene da un altro account). */
export function importBackup(userId: string, backup: Backup, db: Db = getDb()): ApplyResult {
  const deviceId = localDeviceId(db);
  const rows: WireRow[] = [
    ...backup.watchlist.map((w): WireRow => ({ table: "watchlist", id: watchlistIdFor(userId, w.media.anilistId), userId, deviceId, ...w })),
    ...backup.progress.map((p): WireRow => ({
      table: "progress",
      id: progressIdFor(userId, p.media.anilistId, p.episodeNumber),
      userId,
      deviceId,
      ...p,
    })),
    ...backup.notifications.map((n): WireRow => ({
      table: "notifications",
      id: notificationIdFor(userId, n.media.anilistId, n.episodeNumber),
      userId,
      deviceId,
      ...n,
    })),
    ...backup.settings.map((s): WireRow => ({ table: "user_settings", id: settingIdFor(userId, s.key), userId, deviceId, ...s })),
  ];
  const result = applyChanges(db, rows);
  if (result.applied > 0) notifyLocalChange();
  return result;
}
