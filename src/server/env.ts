import { z } from "zod";
import { LEGACY } from "@/lib/legacy-names";

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const flag = z.preprocess(emptyToUndefined, z.enum(["0", "1"]).optional());

const EnvSchema = z.object({
  PROXY_SIGNING_SECRET: z
    .string({ error: "PROXY_SIGNING_SECRET mancante" })
    .min(32, "PROXY_SIGNING_SECRET deve avere almeno 32 caratteri"),
  OUTBOUND_UA: z
    .string({ error: "OUTBOUND_UA mancante" })
    .min(1, "OUTBOUND_UA mancante"),
  OUTBOUND_PROXY: z.preprocess(emptyToUndefined, z.url().optional()),
  DOH_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  ANIGATE_MOCK: flag,
  ANILIST_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  ANILIST_FIXTURES: flag,
  ANILIST_RECORD: flag,
  NTFY_URL: z.preprocess(emptyToUndefined, z.url().optional()),
});

export type Env = z.infer<typeof EnvSchema>;

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/** Legge e valida le variabili server. Mai importare da codice client. */
export function getEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new EnvError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  return parsed.data;
}

export function isMockMode(): boolean {
  // Task 010: un .env non ancora aggiornato dal bootstrap ha la chiave col vecchio nome.
  return (process.env.ANIGATE_MOCK || process.env[LEGACY.mockEnv]) === "1";
}

/** AniList servito da fixture su disco: nessuna chiamata di rete (test e CI). */
export function isAniListFixtureMode(): boolean {
  return process.env.ANILIST_FIXTURES === "1";
}

/** Registra su disco le risposte AniList reali come fixture (`pnpm fixtures:record`). */
export function isAniListRecordMode(): boolean {
  return process.env.ANILIST_RECORD === "1" && !isAniListFixtureMode();
}

const SyncEnvSchema = z.object({
  SYNC_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(3210)),
  SYNC_MDNS: z.preprocess(emptyToUndefined, z.enum(["0", "1"]).default("1")),
  SYNC_DEVICE_NAME: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(64).optional()),
});

export type SyncEnv = { port: number; mdns: boolean; deviceName: string | undefined };

/** Variabili del servizio di sync (SPEC §18), tutte opzionali con default. */
export function getSyncEnv(): SyncEnv {
  const parsed = SyncEnvSchema.safeParse(process.env);
  if (!parsed.success) throw new EnvError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return { port: parsed.data.SYNC_PORT, mdns: parsed.data.SYNC_MDNS === "1", deviceName: parsed.data.SYNC_DEVICE_NAME };
}
