import { PROVIDERS } from "@/config/providers";
import { isMockMode } from "../env";
import { isProviderEnabled } from "../providers/state";
import { createGenericAdapter } from "./generic";
import { mockAdapter } from "./mock";
import type { Adapter } from "./types";

export type RegisteredAdapter = { adapter: Adapter; priority: number };

/**
 * Factory degli adapter reali per nome provider. Vuota finché non arriva un
 * adapter reale; ognuno riceve la `base` da providers.ts.
 */
const FACTORIES: Record<string, (base: string) => Adapter> = {
  p1: (base) => createGenericAdapter("p1", base),
  p2: (base) => createGenericAdapter("p2", base),
  p3: (base) => createGenericAdapter("p3", base),
  p4: (base) => createGenericAdapter("p4", base),
};

/** Tutti gli adapter configurati, anche disattivati (per l'health check). Con ANISTREAM_MOCK=1 solo il mock. */
export function getAllAdapters(): RegisteredAdapter[] {
  if (isMockMode()) return [{ adapter: mockAdapter, priority: 0 }];
  return [...PROVIDERS]
    .filter((p) => p.base !== "")
    .sort((a, b) => a.priority - b.priority)
    .flatMap((p) => {
      const factory = FACTORIES[p.name];
      return factory ? [{ adapter: factory(p.base), priority: p.priority }] : [];
    });
}

/** Adapter usati da ensureEpisodes e resolve: esclusi quelli disattivati in provider_state. */
export function getActiveAdapters(): RegisteredAdapter[] {
  return getAllAdapters().filter((r) => isProviderEnabled(r.adapter.name));
}

export function hasAdapterFactory(name: string): boolean {
  return name in FACTORIES;
}
