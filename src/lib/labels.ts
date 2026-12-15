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
