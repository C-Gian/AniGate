import { z } from "zod";

/**
 * Forme delle risposte di To:Tally (task 013) e del modulo AniGate
 * (contratto v1.1 in docs/contratto_totally.md, task 014). Zod tollerante ai campi in
 * più (vengono scartati); forma non valida = errore gestito, mai crash.
 */

/** ID che To:Tally può mandare come numero o stringa: per AniGate è sempre testo. */
export const IdSchema = z.union([z.string().min(1), z.number().int()]).transform(String);
const Iso = z.string().min(1);

export const TokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  expiresAtUtc: Iso,
  refreshToken: z.string().min(1),
  refreshExpiresAtUtc: Iso,
  tokenType: z.string().optional(),
  user: z.object({
    id: IdSchema,
    email: z.string(),
    displayName: z.string().nullish(),
  }),
});
export type TokenResponse = z.infer<typeof TokenResponseSchema>;

export const TOTALLY_STATUSES = ["planned", "inProgress", "completed", "onHold", "dropped"] as const;
export type TotallyStatus = (typeof TOTALLY_STATUSES)[number];

export const LibraryItemSchema = z.object({
  id: IdSchema,
  mediaType: z.string(),
  provider: z.string(),
  externalId: z.string(),
  title: z.string().nullish(),
  artworkUrl: z.string().nullish(),
  status: z.enum(TOTALLY_STATUSES),
  isFavorite: z.boolean().nullish(),
  lastActivityAtUtc: z.string().nullish(),
});
export type LibraryItem = z.infer<typeof LibraryItemSchema>;

/** `POST /library/lookup` (contratto v1.1): array delle sole voci presenti. */
export const LibraryLookupSchema = z.array(LibraryItemSchema);

export const LibraryPageSchema = z.object({
  items: z.array(LibraryItemSchema),
  page: z.number().int().nullish(),
  pageSize: z.number().int().nullish(),
  hasNextPage: z.boolean(),
  nextCursor: z.string().nullish(),
  totalCount: z.number().int().nullish(),
});

export const WatchedIdsSchema = z.array(IdSchema);

/**
 * `GET /catalog/search` (task 015; forma in docs/contratto_totally.md,
 * "Ricerca catalogo"). Campi in più tollerati.
 */
export const CatalogSearchItemSchema = z.object({
  provider: z.string().nullish(),
  externalId: z.string(),
  mediaType: z.string().nullish(),
  title: z.string().nullish(),
  alternativeTitle: z.string().nullish(),
  originalTitle: z.string().nullish(),
  artworkUrl: z.string().nullish(),
  startDate: z.object({ year: z.number().int().nullish(), month: z.number().int().nullish(), day: z.number().int().nullish() }).nullish(),
});
export type CatalogSearchItem = z.infer<typeof CatalogSearchItemSchema>;
export const CatalogSearchSchema = z.object({ provider: z.string().nullish(), items: z.array(CatalogSearchItemSchema) });

export const CatalogDetailSchema = z.object({
  typeSpecific: z
    .object({
      seasons: z
        .array(z.object({ number: z.number().int(), episodeCount: z.number().int().nullish(), isSpecial: z.boolean().nullish() }))
        .nullish(),
    })
    .nullish(),
});

export const CatalogEpisodeSchema = z.object({
  seasonNumber: z.number().int(),
  episodeNumber: z.number().int(),
  trackingId: IdSchema,
  isSpecial: z.boolean().nullish(),
  airDate: z.object({ year: z.number().int(), month: z.number().int().nullish(), day: z.number().int().nullish() }).nullish(),
});
export type CatalogEpisode = z.infer<typeof CatalogEpisodeSchema>;

export const CatalogSeasonSchema = z.object({ episodes: z.array(CatalogEpisodeSchema) });

export const ProfileSchema = z.object({
  userId: IdSchema.nullish(),
  displayName: z.string().nullish(),
  nickname: z.string().nullish(),
  biography: z.string().nullish(),
  email: z.string().nullish(),
  createdAtUtc: z.string().nullish(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const NotificationSchema = z.object({
  id: IdSchema,
  type: z.string().nullish(),
  mediaType: z.string().nullish(),
  provider: z.string().nullish(),
  externalId: z.string().nullish(),
  seasonNumber: z.number().int().nullish(),
  episodeNumber: z.number().int().nullish(),
  mediaTitle: z.string().nullish(),
  episodeTitle: z.string().nullish(),
  releasedAtUtc: z.string().nullish(),
  createdAtUtc: z.string().nullish(),
  isRead: z.boolean().nullish(),
  readAtUtc: z.string().nullish(),
});
export type TotallyNotification = z.infer<typeof NotificationSchema>;

export const NotificationPageSchema = z.object({
  items: z.array(NotificationSchema),
  hasNextPage: z.boolean().nullish(),
  unreadCount: z.number().int().nullish(),
  nextCursor: z.string().nullish(),
});

export const UnreadCountSchema = z.union([z.number().int(), z.object({ unreadCount: z.number().int() }).transform((v) => v.unreadCount)]);

// --- Modulo AniGate (contratto, appendice del task) -----------------------------

export const PlaybackItemSchema = z.object({
  anilistId: z.number().int().positive(),
  episode: z.number().int().min(1),
  positionSeconds: z.number().min(0),
  durationSeconds: z.number().min(0).nullable(),
  watchedAtUtc: z.string().nullable(),
  updatedAtUtc: Iso,
});
export type PlaybackItem = z.infer<typeof PlaybackItemSchema>;
export const PlaybackListSchema = z.object({ items: z.array(PlaybackItemSchema) });

export const SettingsListSchema = z.object({
  items: z.array(z.object({ key: z.string(), value: z.string(), updatedAtUtc: z.string().nullish() })),
});

export const WatchTimeListSchema = z.object({ items: z.array(z.object({ day: z.string(), seconds: z.number().min(0) })) });

export const EXTRA_STATES = ["watching", "completed", "dropped", "planning"] as const;
export const ExtraWatchlistSchema = z.object({
  items: z.array(z.object({ anilistId: z.number().int().positive(), state: z.enum(EXTRA_STATES), createdAtUtc: z.string().nullish(), updatedAtUtc: z.string().nullish() })),
});

export const WatchedDetailsSchema = z.object({
  items: z.array(z.object({ trackingId: IdSchema, watchedAtUtc: z.string().nullish() })),
});

/** ProblemDetails (RFC 9457) degli errori: solo per il messaggio. */
export const ProblemSchema = z.object({ title: z.string().nullish(), detail: z.string().nullish() });
