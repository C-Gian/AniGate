import type { Locale, MessageKey, Vars } from "./index";

/**
 * Date e numeri nella lingua scelta (task 009). Inglese con le convenzioni
 * britanniche (giorno/mese, 24 ore), italiano come prima. Ora locale del PC:
 * server e browser sono sulla stessa macchina.
 */
export type Formatters = ReturnType<typeof createFormatters>;

export const INTL_LOCALE: Record<Locale, string> = { en: "en-GB", it: "it-IT" };

const pad = (n: number) => String(n).padStart(2, "0");
const slashDate = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

export function createFormatters(locale: Locale, t: (key: MessageKey, vars?: Vars) => string) {
  const tag = INTL_LOCALE[locale];
  const dateMedium = new Intl.DateTimeFormat(tag, { dateStyle: "medium" });
  const monthYear = new Intl.DateTimeFormat(tag, { month: "long", year: "numeric" });
  const dateTime = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" });
  const weekdayShort = new Intl.DateTimeFormat(tag, { weekday: "short" });
  const dayMonth = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayLong = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
  const monthShort = new Intl.DateTimeFormat(tag, { month: "short" });
  const number = new Intl.NumberFormat(tag);
  const score = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return {
    /** Data AniList "YYYY", "YYYY-MM" o "YYYY-MM-DD" (senza ora). */
    date(value: string | null): string {
      if (!value) return "—";
      const [y, m, d] = value.split("-").map(Number);
      if (!m) return String(y);
      return (d ? dateMedium : monthYear).format(new Date(y, m - 1, d || 1));
    },
    dateTime: (iso: string) => dateTime.format(new Date(iso)),
    slashDate,
    /** "dd/MM/yyyy - HH:mm" in ora locale (prossimo episodio, task 009): uguale in tutte le lingue. */
    slashDateTime(iso: string): string {
      const d = new Date(iso);
      return `${slashDate(d)} - ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    weekdayShort: (d: Date) => weekdayShort.format(d),
    dayMonth: (d: Date) => dayMonth.format(d),
    time: (d: Date) => time.format(d),
    dayLong: (d: Date) => dayLong.format(d),
    monthShort: (d: Date) => monthShort.format(d),
    number: (n: number) => number.format(n),
    /** Punteggio AniList (0-100) in decimi, es. "7.9" / "7,9". */
    score: (value: number | null | undefined) => (value ? score.format(value / 10) : "—"),
    /** "Uscito" oppure il conto alla rovescia, es. "in 1d 2h" / "tra 1g 2h". */
    airing(airingAt: string, nowMs: number): string {
      const diff = Date.parse(airingAt) - nowMs;
      if (diff <= 0) return t("airing.released");
      const minutes = Math.ceil(diff / 60_000);
      const d = Math.floor(minutes / 1440);
      const h = Math.floor((minutes % 1440) / 60);
      const m = minutes % 60;
      const parts = [
        d ? t("airing.days", { n: d }) : "",
        h ? t("airing.hours", { n: h }) : "",
        !d && (m || !h) ? t("airing.minutes", { n: m }) : "",
      ].filter(Boolean);
      return t("airing.in", { time: parts.join(" ") });
    },
  };
}
