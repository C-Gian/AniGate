import { PROVIDERS } from "@/config/providers";
import { hasAdapterFactory } from "./adapters/registry";
import { MOCK_PROVIDER } from "./adapters/mock";
import { isMockMode } from "./env";
import { getProviderStates, healthOf } from "./providers/state";

export type ProviderStatus = {
  name: string;
  configured: boolean;
  enabled: boolean;
  health: ReturnType<typeof healthOf>;
  consecutiveFailures: number;
  latencyMs: number | null;
  lastCheckedAt: string | null;
};

/** Stato reale dei provider per la pagina impostazioni (da providers.ts + provider_state). */
export function listProviderStatus(): ProviderStatus[] {
  const states = getProviderStates();
  const names = [
    ...(isMockMode() ? [{ name: MOCK_PROVIDER, configured: true }] : []),
    ...PROVIDERS.map((p) => ({ name: p.name, configured: p.base !== "" && hasAdapterFactory(p.name) })),
  ];
  return names.map(({ name, configured }) => {
    const row = states.get(name);
    return {
      name,
      configured,
      enabled: row?.enabled ?? true,
      health: healthOf(row),
      consecutiveFailures: row?.consecutiveFailures ?? 0,
      latencyMs: row?.latencyMs ?? null,
      lastCheckedAt: row?.lastCheckedAt ?? null,
    };
  });
}
