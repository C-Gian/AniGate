import { index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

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

// --- Sessioni To:Tally e coda di uscita (task 013) ------------------------------
//
// I dati dell'utente stanno su To:Tally (SPEC §20): qui restano solo la
// sessione di AniGate col refresh token cifrato e le scritture non ancora inviate.

/** Sessione AniGate. `id` = SHA-256 del token nel cookie; refresh token cifrato (AES-256-GCM). */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  totallyUserId: text("totally_user_id").notNull(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  refreshExpiresAt: text("refresh_expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

/**
 * Coda di uscita verso To:Tally (blocco G): scritture in attesa (posizioni e
 * secondi guardati, inviati a gruppi) o fallite per rete/timeout/5xx/429, che
 * un job ritenta con backoff. `payload` è JSON.
 */
export const outbox = sqliteTable(
  "outbox",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: text("session_id").notNull(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(),
    payload: text("payload").notNull(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: text("next_attempt_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("outbox_next_idx").on(t.nextAttemptAt), index("outbox_user_kind_idx").on(t.userId, t.kind)],
);

export const appLog = sqliteTable("app_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: text("at").notNull(),
  level: text("level", { enum: ["warn", "error"] }).notNull(),
  source: text("source", { enum: ["server", "client"] }).notNull(),
  area: text("area", { enum: ["player", "totally", "proxy", "anilist", "provider", "jobs"] }).notNull(),
  message: text("message").notNull(),
  detail: text("detail"),
  count: integer("count").notNull().default(1),
}, (table) => [index("app_log_at_idx").on(table.at, table.id)]);
