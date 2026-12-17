/**
 * Etichette dei riquadri "Stagioni e correlati" (task 009): i titoli TV/ONA
 * della catena prequel/sequel diventano "Season 1", "Season 2"… in ordine
 * cronologico; gli altri prendono il formato (Movie, OVA, Special…). Solo dati:
 * usabile anche lato client.
 */
export type SeasonLike = { anilistId: number; format: string | null; inChain: boolean };

const SEASON_FORMATS = new Set(["TV", "TV_SHORT", "ONA"]);

export type SeasonLabel = { kind: "season"; number: number } | { kind: "format"; format: string | null };

/** `items` già in ordine cronologico. */
export function seasonLabels<T extends SeasonLike>(items: T[]): Map<number, SeasonLabel> {
  const out = new Map<number, SeasonLabel>();
  let n = 0;
  for (const item of items) {
    if (item.inChain && item.format !== null && SEASON_FORMATS.has(item.format)) out.set(item.anilistId, { kind: "season", number: ++n });
    else out.set(item.anilistId, { kind: "format", format: item.format });
  }
  return out;
}
