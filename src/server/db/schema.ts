import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

/** SPEC §5. Tutte le date sono stringhe ISO 8601 UTC. Nessun blob. */

export const media = sqliteTable("media", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  anilistId: integer("anilist_id").notNull().unique(),
  title: text("title").notNull(),
  coverUrl: text("cover_url"),
  episodesCount: integer("episodes_count"),
  status: text("status"),
  seasonYear: integer("season_year"),
  availability: text("availability", { enum: ["ok", "unavailable"] })
    .notNull()
    .default("ok"),
  unavailableAt: text("unavailable_at"),
  lastWinningProvider: text("last_winning_provider"),
});

export const episodes = sqliteTable(
  "episodes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    mediaId: integer("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    provider: text("provider").notNull(),
    epId: text("ep_id").notNull(),
  },
  (t) => [unique("episodes_media_number_provider_unique").on(t.mediaId, t.number, t.provider)],
);

export const progress = sqliteTable(
  "progress",
  {
    mediaId: integer("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    episodeNumber: integer("episode_number").notNull(),
    positionSeconds: integer("position_seconds").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.episodeNumber] })],
);

export const watchlist = sqliteTable("watchlist", {
  mediaId: integer("media_id")
    .primaryKey()
    .references(() => media.id, { onDelete: "cascade" }),
  state: text("state").notNull(),
  createdAt: text("created_at").notNull(),
});

export const kvCache = sqliteTable("kv_cache", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const providerState = sqliteTable("provider_state", {
  provider: text("provider").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  latencyMs: integer("latency_ms"),
  lastCheckedAt: text("last_checked_at"),
});

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mediaId: integer("media_id")
    .notNull()
    .references(() => media.id, { onDelete: "cascade" }),
  episodeNumber: integer("episode_number").notNull(),
  airingAt: text("airing_at").notNull(),
  seen: integer("seen", { mode: "boolean" }).notNull().default(false),
});
