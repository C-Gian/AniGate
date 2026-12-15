import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { providerState } from "../db/schema";

export type ProviderStateRow = typeof providerState.$inferSelect;
export type ProviderHealth = "ok" | "fail" | "unknown" | "never";

export function getProviderStates(): Map<string, ProviderStateRow> {
  return new Map(getDb().select().from(providerState).all().map((r) => [r.provider, r]));
}

/** Un provider senza riga in provider_state è attivo. */
export function isProviderEnabled(name: string): boolean {
  const row = getDb().select().from(providerState).where(eq(providerState.provider, name)).get();
  return row?.enabled ?? true;
}

/**
 * Stato derivato senza colonne extra (SPEC §11):
 * never = mai sondato · fail = ultimo controllo fallito · ok = latenza registrata · unknown = niente da sondare.
 */
export function healthOf(row: ProviderStateRow | undefined): ProviderHealth {
  if (!row?.lastCheckedAt) return "never";
  if (row.consecutiveFailures > 0) return "fail";
  return row.latencyMs !== null ? "ok" : "unknown";
}

export function upsertProviderState(row: ProviderStateRow): void {
  getDb()
    .insert(providerState)
    .values(row)
    .onConflictDoUpdate({
      target: providerState.provider,
      set: {
        enabled: row.enabled,
        consecutiveFailures: row.consecutiveFailures,
        latencyMs: row.latencyMs,
        lastCheckedAt: row.lastCheckedAt,
      },
    })
    .run();
}
