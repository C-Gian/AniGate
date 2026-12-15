import { PROVIDERS } from "@/config/providers";
import { isMockMode } from "../env";
import { mockAdapter } from "./mock";
import type { Adapter } from "./types";

/**
 * Factory degli adapter reali per nome provider. Vuota nello scaffold:
 * ogni adapter arriverà in un task dedicato e riceverà la `base` da providers.ts.
 */
const FACTORIES: Record<string, (base: string) => Adapter> = {};

/** Adapter attivi in ordine di priorità. Con ANISTREAM_MOCK=1 solo il mock. */
export function getAdapters(): Adapter[] {
  if (isMockMode()) return [mockAdapter];
  return [...PROVIDERS]
    .filter((p) => p.base !== "")
    .sort((a, b) => a.priority - b.priority)
    .flatMap((p) => {
      const factory = FACTORIES[p.name];
      return factory ? [factory(p.base)] : [];
    });
}
