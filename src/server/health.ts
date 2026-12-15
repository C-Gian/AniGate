import { desc, eq } from "drizzle-orm";
import { getAllAdapters, type RegisteredAdapter } from "./adapters/registry";
import { getDb } from "./db/client";
import { episodes } from "./db/schema";
import { getProviderStates, upsertProviderState, type ProviderStateRow } from "./providers/state";
import { nowIso } from "./time";

/** Disattivazione dopo N fallimenti consecutivi (SPEC §11). */
export const MAX_CONSECUTIVE_FAILURES = 3;

export type HealthOutcome = { provider: string; result: "ok" | "fail" | "unknown"; latencyMs: number | null };

/**
 * Health check (SPEC §11). Per ogni adapter, anche disattivato, sonda l'ep_id
 * più recente in `episodes` per quel provider. Senza episodi: stato unknown,
 * nessuna disattivazione. Successo: riattiva e azzera i fallimenti.
 */
export async function runHealthCheck(
  options: { adapters?: RegisteredAdapter[]; now?: () => number } = {},
): Promise<HealthOutcome[]> {
  const now = options.now ?? Date.now;
  const states = getProviderStates();
  const outcomes: HealthOutcome[] = [];

  for (const { adapter } of options.adapters ?? getAllAdapters()) {
    const prev: ProviderStateRow = states.get(adapter.name) ?? {
      provider: adapter.name,
      enabled: true,
      consecutiveFailures: 0,
      latencyMs: null,
      lastCheckedAt: null,
    };
    const probe = getDb()
      .select({ epId: episodes.epId })
      .from(episodes)
      .where(eq(episodes.provider, adapter.name))
      .orderBy(desc(episodes.id))
      .limit(1)
      .get();

    if (!probe) {
      upsertProviderState({ ...prev, latencyMs: null, lastCheckedAt: nowIso() });
      outcomes.push({ provider: adapter.name, result: "unknown", latencyMs: null });
      continue;
    }

    const started = now();
    try {
      await adapter.resolve(probe.epId);
      const latencyMs = Math.max(0, Math.round(now() - started));
      upsertProviderState({ provider: adapter.name, enabled: true, consecutiveFailures: 0, latencyMs, lastCheckedAt: nowIso() });
      outcomes.push({ provider: adapter.name, result: "ok", latencyMs });
    } catch {
      const failures = prev.consecutiveFailures + 1;
      upsertProviderState({
        provider: adapter.name,
        enabled: failures >= MAX_CONSECUTIVE_FAILURES ? false : prev.enabled,
        consecutiveFailures: failures,
        latencyMs: null,
        lastCheckedAt: nowIso(),
      });
      outcomes.push({ provider: adapter.name, result: "fail", latencyMs: null });
    }
  }
  return outcomes;
}
