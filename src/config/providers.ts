export type ProviderConfig = { name: string; base: string; priority: number };

/**
 * Unica sorgente dei provider (SPEC §4).
 * `base === ""` → adapter ignorato. Le basi reali le compila l'umano.
 */
export const PROVIDERS: ProviderConfig[] = [
  { name: "p1", base: "https://api.aniflow.cc", priority: 1 },
  { name: "p2", base: "", priority: 2 },
  { name: "p3", base: "", priority: 3 },
  { name: "p4", base: "", priority: 4 },
];
