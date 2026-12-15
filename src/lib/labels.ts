/** Etichette italiane per i valori AniList. Solo testo: usabile anche lato client. */

export const FORMAT_LABELS: Record<string, string> = {
  TV: "TV",
  TV_SHORT: "TV corto",
  MOVIE: "Film",
  SPECIAL: "Speciale",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Musica",
};

export const STATUS_LABELS: Record<string, string> = {
  FINISHED: "Concluso",
  RELEASING: "In corso",
  NOT_YET_RELEASED: "Non ancora uscito",
  CANCELLED: "Cancellato",
  HIATUS: "In pausa",
};

export const SEASON_LABELS: Record<string, string> = {
  WINTER: "Inverno",
  SPRING: "Primavera",
  SUMMER: "Estate",
  FALL: "Autunno",
};

export const label = (map: Record<string, string>, v: string | null | undefined) =>
  v ? (map[v] ?? v) : "—";

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Punteggio AniList (0-100) in decimi, come "7.9". */
export const formatScore = (score: number | null | undefined) => (score ? (score / 10).toFixed(1) : "—");

export const SORT_LABELS: Record<string, string> = {
  SEARCH_MATCH: "Pertinenza",
  POPULARITY_DESC: "Popolarità",
  SCORE_DESC: "Punteggio",
  TRENDING_DESC: "Trending",
  START_DATE_DESC: "Più recenti",
  START_DATE: "Meno recenti",
  TITLE_ROMAJI: "Titolo A-Z",
  TITLE_ROMAJI_DESC: "Titolo Z-A",
};

/** Data (senza ora) nel formato italiano; accetta anche "YYYY" e "YYYY-MM". */
export function formatDate(value: string | null): string {
  if (!value) return "—";
  const [y, m, d] = value.split("-").map(Number);
  if (!m) return String(y);
  const opts: Intl.DateTimeFormatOptions = d ? { dateStyle: "medium" } : { month: "long", year: "numeric" };
  return new Intl.DateTimeFormat("it-IT", opts).format(new Date(y, m - 1, d || 1));
}

/** "Uscito" oppure il conto alla rovescia, es. "tra 1h 12m". */
export function airingStatus(airingAt: string, nowMs: number): string {
  const diff = Date.parse(airingAt) - nowMs;
  if (diff <= 0) return "Uscito";
  const minutes = Math.ceil(diff / 60_000);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  return `tra ${[d ? `${d}g` : "", h ? `${h}h` : "", !d && (m || !h) ? `${m}m` : ""].filter(Boolean).join(" ")}`;
}
