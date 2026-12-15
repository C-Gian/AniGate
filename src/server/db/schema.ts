import {
  index,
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
  // Task 006: dati AniList per la tabella della watchlist, il catalogo locale (lettera A-Z) e il mock.
  format: text("format"),
  season: text("season"),
  averageScore: integer("average_score"),
  /** Prossimo episodio in uscita (AniList nextAiringEpisode), se in corso. */
  nextEpisode: integer("next_episode"),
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

// --- Account e dati utente sincronizzati (SPEC §18) ----------------------------
//
// Ogni riga utente ha: id UUID (v5 dalla chiave naturale, così due dispositivi
// che creano la stessa riga producono lo stesso id), user_id, updated_at,
// device_id (dispositivo dell'ultima modifica), deleted_at (tombstone: la riga
// cancellata resta, con deleted_at valorizzato) e rev (contatore locale delle
// modifiche, usato solo come cursore della sync; non viaggia in rete).

const syncColumns = {
  updatedAt: text("updated_at").notNull(),
  deviceId: text("device_id").notNull(),
  deletedAt: text("deleted_at"),
  rev: integer("rev").notNull().default(0),
};

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    createdAt: text("created_at").notNull(),
    ...syncColumns,
  },
  (t) => [index("users_rev_idx").on(t.rev)],
);

/** Sessioni locali (mai sincronizzate). `id` = SHA-256 del token nel cookie. */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const progress = sqliteTable(
  "progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaId: integer("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    episodeNumber: integer("episode_number").notNull(),
    positionSeconds: integer("position_seconds").notNull().default(0),
    /** Durata dell'episodio vista dal player (task 006); null se non ancora nota. */
    durationSeconds: integer("duration_seconds"),
    /** Prima volta oltre l'80% della durata (episodio "visto", task 006). */
    watchedAt: text("watched_at"),
    ...syncColumns,
  },
  (t) => [
    unique("progress_user_media_episode_unique").on(t.userId, t.mediaId, t.episodeNumber),
    index("progress_rev_idx").on(t.rev),
  ],
);

export const watchlist = sqliteTable(
  "watchlist",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaId: integer("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    state: text("state").notNull(),
    createdAt: text("created_at").notNull(),
    ...syncColumns,
  },
  (t) => [unique("watchlist_user_media_unique").on(t.userId, t.mediaId), index("watchlist_rev_idx").on(t.rev)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaId: integer("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    episodeNumber: integer("episode_number").notNull(),
    airingAt: text("airing_at").notNull(),
    seen: integer("seen", { mode: "boolean" }).notNull().default(false),
    ...syncColumns,
  },
  (t) => [
    unique("notifications_user_media_episode_unique").on(t.userId, t.mediaId, t.episodeNumber),
    index("notifications_rev_idx").on(t.rev),
  ],
);

/** Preferenze per account (qualità, autoplay, sottotitoli...). `value` è JSON. */
export const userSettings = sqliteTable(
  "user_settings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    ...syncColumns,
  },
  (t) => [unique("user_settings_user_key_unique").on(t.userId, t.key), index("user_settings_rev_idx").on(t.rev)],
);

// --- Stato locale della sync (mai sincronizzato) ------------------------------

/** Identità di questa installazione: una sola riga. */
export const localDevice = sqliteTable("local_device", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
});

/** Contatori locali: `rev` (ultima revisione assegnata), `remote_version` (modifiche arrivate dalla sync). */
export const syncMeta = sqliteTable("sync_meta", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

/** Dispositivi associati. `shared_key`: chiave HMAC+cifratura (base64url), solo locale. */
export const syncPeers = sqliteTable("sync_peers", {
  deviceId: text("device_id").primaryKey(),
  name: text("name").notNull(),
  host: text("host").notNull(),
  port: integer("port").notNull(),
  sharedKey: text("shared_key").notNull(),
  pairedAt: text("paired_at").notNull(),
  lastSyncAt: text("last_sync_at"),
  lastAttemptAt: text("last_attempt_at"),
  lastError: text("last_error"),
  /** Ultima rev del peer già ricevuta. */
  pullCursor: integer("pull_cursor").notNull().default(0),
  /** Ultima rev locale che il peer ha confermato. */
  pushCursor: integer("push_cursor").notNull().default(0),
});

// --- Dati di prima degli account (task 003) -----------------------------------
// La migrazione 0001 copia qui watchlist, progresso e notifiche esistenti; il
// primo account registrato li riceve e le tabelle vengono svuotate.

export const legacyWatchlist = sqliteTable("legacy_watchlist", {
  mediaId: integer("media_id").primaryKey(),
  state: text("state").notNull(),
  createdAt: text("created_at").notNull(),
});

export const legacyProgress = sqliteTable(
  "legacy_progress",
  {
    mediaId: integer("media_id").notNull(),
    episodeNumber: integer("episode_number").notNull(),
    positionSeconds: integer("position_seconds").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.episodeNumber] })],
);

export const legacyNotifications = sqliteTable("legacy_notifications", {
  id: integer("id").primaryKey(),
  mediaId: integer("media_id").notNull(),
  episodeNumber: integer("episode_number").notNull(),
  airingAt: text("airing_at").notNull(),
  seen: integer("seen", { mode: "boolean" }).notNull(),
});
