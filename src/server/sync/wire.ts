import { z } from "zod";
import { IncomingWatchlistStateSchema } from "../watchlist";
import { LEGACY } from "@/lib/legacy-names";

/**
 * Formato dei dati scambiati tra dispositivi (SPEC §18). Tutto ciò che arriva
 * dalla rete passa da qui: forma non valida = errore gestito, mai crash.
 * Gli anime viaggiano come anilist_id + snapshot (l'id interno di `media` è
 * diverso su ogni dispositivo).
 */
export const SYNC_PROTOCOL = 1;
export const MAX_ROWS_PER_MESSAGE = 500;
export const MAX_BODY_BYTES = 16 * 1024 * 1024;

export const IsoSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, "data ISO 8601 UTC attesa");
export const UuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, "UUID atteso");
const PosInt = z.number().int().positive().max(2_000_000_000);
const B64Url = z.string().regex(/^[A-Za-z0-9_-]+$/).max(200);
export const DeviceNameSchema = z.string().trim().min(1).max(64);

/**
 * Copertina: solo l'host AniList ammesso da next/image o un percorso locale.
 * Un valore diverso diventa null (segnaposto): mai un host esterno nel browser.
 */
const CoverSchema = z
  .string()
  .max(500)
  .nullable()
  .transform((v) => (v && (/^https:\/\/s4\.anilist\.co\//.test(v) || /^\/(?!\/)/.test(v)) ? v : null));

export const MediaSnapshotSchema = z.object({
  anilistId: PosInt,
  title: z.string().min(1).max(500),
  coverUrl: CoverSchema,
  episodesCount: z.number().int().min(0).max(100_000).nullable(),
  status: z.string().max(40).nullable(),
  seasonYear: z.number().int().min(1900).max(3000).nullable(),
  // Task 006: campi facoltativi (un dispositivo non aggiornato non li manda e li ignora).
  format: z.string().max(20).nullish().transform((v) => v ?? null),
  averageScore: z.number().int().min(0).max(100).nullish().transform((v) => v ?? null),
});

const Sync = {
  id: UuidSchema,
  updatedAt: IsoSchema,
  deviceId: UuidSchema,
  deletedAt: IsoSchema.nullable(),
};

export const UserRowSchema = z.object({
  table: z.literal("users"),
  ...Sync,
  username: z.string().min(3).max(32).regex(/^[a-z0-9._-]+$/),
  passwordHash: z.string().min(1).max(300),
  createdAt: IsoSchema,
});

export const WatchlistRowSchema = z.object({
  table: z.literal("watchlist"),
  ...Sync,
  userId: UuidSchema,
  media: MediaSnapshotSchema,
  // Accetta anche gli stati di prima del task 006 ("paused") e li converte nella lista attuale.
  state: IncomingWatchlistStateSchema,
  createdAt: IsoSchema,
});

export const ProgressRowSchema = z.object({
  table: z.literal("progress"),
  ...Sync,
  userId: UuidSchema,
  media: MediaSnapshotSchema,
  episodeNumber: PosInt,
  positionSeconds: z.number().int().min(0).max(1_000_000),
  // Task 006, facoltativi per compatibilità con i dispositivi non aggiornati.
  durationSeconds: z.number().int().min(0).max(1_000_000).nullish().transform((v) => v ?? null),
  watchedAt: IsoSchema.nullish().transform((v) => v ?? null),
});

export const NotificationRowSchema = z.object({
  table: z.literal("notifications"),
  ...Sync,
  userId: UuidSchema,
  media: MediaSnapshotSchema,
  episodeNumber: PosInt,
  airingAt: IsoSchema,
  seen: z.boolean(),
});

export const SettingRowSchema = z.object({
  table: z.literal("user_settings"),
  ...Sync,
  userId: UuidSchema,
  key: z.string().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/),
  value: z.string().max(4096),
});

export const WireRowSchema = z.discriminatedUnion("table", [
  UserRowSchema,
  WatchlistRowSchema,
  ProgressRowSchema,
  NotificationRowSchema,
  SettingRowSchema,
]);
export type WireRow = z.infer<typeof WireRowSchema>;
export type SyncTable = WireRow["table"];

const Rows = z.array(WireRowSchema).max(MAX_ROWS_PER_MESSAGE * 2);
const Rev = z.number().int().min(0);

/** A → B: le mie modifiche (`changes`, fino alla mia rev `upTo`) e da dove voglio le tue (`since`). */
export const ExchangeRequestSchema = z.object({ since: Rev, changes: Rows, upTo: Rev });
export type ExchangeRequest = z.infer<typeof ExchangeRequestSchema>;

/** B → A: modifiche di B dopo `since` (fino a `upTo`), `more` se ce ne sono altre, `ack` = rev di A applicata. */
export const ExchangeResponseSchema = z.object({ changes: Rows, upTo: Rev, more: z.boolean(), maxRev: Rev, ack: Rev });
export type ExchangeResponse = z.infer<typeof ExchangeResponseSchema>;

export const HelloSchema = z.object({
  // Task 010: anche i PC non ancora aggiornati.
  app: z.enum(["anigate", LEGACY.sync.app]),
  protocol: z.literal(SYNC_PROTOCOL),
  deviceId: UuidSchema,
  name: DeviceNameSchema,
});
export type Hello = z.infer<typeof HelloSchema>;

export const PairRequestSchema = z.object({
  deviceId: UuidSchema,
  name: DeviceNameSchema,
  port: z.number().int().min(1).max(65535),
  publicKey: B64Url,
  proof: B64Url,
});
export type PairRequest = z.infer<typeof PairRequestSchema>;

export const PairResponseSchema = z.object({
  deviceId: UuidSchema,
  name: DeviceNameSchema,
  publicKey: B64Url,
  proof: B64Url,
});
export type PairResponse = z.infer<typeof PairResponseSchema>;

export const ErrorBodySchema = z.object({ error: z.string().max(500) });
