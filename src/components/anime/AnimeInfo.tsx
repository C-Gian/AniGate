import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getI18n } from "@/i18n/server";
import { airedEpisodeCount } from "@/lib/airing";
import { cn } from "@/lib/utils";
import type { MediaDetailData } from "@/server/anilist/types";
import { CoverImage } from "../media/CoverImage";

/**
 * Scheda della pagina player (task 006; task 007: a tutta larghezza sotto il
 * player; task 009/011: dati, generi, badge leggibili). Da 900 px, tre
 * colonne. A sinistra solo la copertina; al centro titolo,
 * generi, sinossi e, staccati, i riquadri di "Stagioni e correlati"
 * (`seasons`, in streaming); a destra un pannello a parte con formato e
 * stato in alto e sotto la lista etichetta/valore (uscita, episodi,
 * punteggio evidenziato, preferiti, studio, durata). Sotto i 900 px le
 * parti vanno una sotto l'altra: copertina e titolo affiancati, pannello,
 * sinossi, stagioni.
 * La lista e il prossimo episodio stanno nella riga sotto il player.
 * `id="info"`: destinazione del pulsante Info del carousel.
 */
export async function AnimeInfo({
  detail,
  seasons,
}: {
  detail: MediaDetailData;
  /** Episodio aperto: non più mostrato (task 011), resta nel tipo per la pagina che lo passa. */
  episode: number;
  seasons: React.ReactNode;
}) {
  const { t, tn, f, code } = await getI18n();
  const aired = airedEpisodeCount(detail.status, detail.nextEpisode?.episode ?? null);
  const facts: { key: string; label: string; value: React.ReactNode; title: string; score?: boolean }[] = [
    { key: "release", label: t("info.release"), value: f.date(detail.startDate), title: f.date(detail.startDate) },
    {
      key: "episodes",
      label: t("info.episodes"),
      value: aired === null ? (detail.episodes?.toString() ?? "—") : tn("info.episodesAiring", aired),
      title: "",
    },
    {
      key: "score",
      label: t("info.score"),
      score: true,
      title: detail.score ? `${f.score(detail.score)} / 10` : "—",
      value: detail.score ? (
        <span className="inline-flex items-center gap-1.5">
          <Star aria-hidden className="size-4 fill-rank-gold text-rank-gold" />
          <span className="text-title-md text-ink">{f.score(detail.score)}</span>
          <span className="text-caption font-semibold text-ink-subtle">/ 10</span>
        </span>
      ) : (
        "—"
      ),
    },
    { key: "favourites", label: t("info.favourites"), value: detail.favourites != null ? f.number(detail.favourites) : "—", title: "" },
    { key: "studio", label: t("info.studio"), value: detail.studios.join(", ") || "—", title: detail.studios.join(", ") },
    { key: "duration", label: t("info.duration"), value: detail.duration ? t("info.minutes", { n: detail.duration }) : "—", title: "" },
  ];
  return (
    <aside
      id="info"
      tabIndex={-1}
      className={cn(
        "grid scroll-mt-24 gap-x-5 gap-y-6 rounded-lg border border-line bg-surface-100 p-4 outline-none sm:gap-x-6 sm:p-6 columns:gap-x-8 columns:p-8",
        "grid-cols-[6.5rem_minmax(0,1fr)] [grid-template-areas:'cover_head'_'panel_panel'_'body_body'] sm:grid-cols-[10rem_minmax(0,1fr)]",
        "columns:grid-cols-[var(--grid-anime-info)] columns:grid-rows-[auto_1fr] columns:[grid-template-areas:'cover_head_panel'_'cover_body_panel']",
      )}
      aria-label={t("info.label")}
      data-testid="info-card"
    >
      <div className="[grid-area:cover]">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} className="rounded-md shadow-card" />
      </div>

      <div className="min-w-0 space-y-3 self-center [grid-area:head] columns:self-start">
        <h1 className="text-title-lg break-words sm:text-display-md columns:text-display-lg">{detail.title}</h1>
        {detail.genres.length > 0 && (
          <ul aria-label={t("info.genres")} className="flex flex-wrap gap-1.5">
            {detail.genres.map((g) => (
              <li key={g}>
                <span className="inline-flex h-7 items-center rounded-full border border-line bg-surface-200 px-3 text-caption font-semibold text-ink-muted">
                  {g}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-w-0 self-start rounded-lg border border-line bg-surface-200/60 p-4 sm:p-5 [grid-area:panel]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="h-7 border-line-strong px-3 text-caption" data-testid="format-badge">
            {code("format", detail.format)}
          </Badge>
          <Badge variant={detail.status === "RELEASING" ? "live" : "outline"} className="h-7 px-3 text-caption" data-testid="status-badge">
            {detail.status === "RELEASING" && <span aria-hidden className="size-1.5 rounded-full bg-success" />}
            {code("status", detail.status)}
          </Badge>
        </div>
        <dl className="mt-4 divide-y divide-line" data-testid="info-facts">
          {facts.map((fact) => (
            <div key={fact.key} className={cn("flex items-center justify-between gap-4", fact.score ? "py-3" : "py-2.5")}>
              <dt className="shrink-0 text-body-sm text-ink-subtle">{fact.label}</dt>
              <dd className="min-w-0 truncate text-right text-body-sm font-semibold text-ink" title={fact.title || undefined}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="min-w-0 [grid-area:body]">
        {detail.description && <p className="line-clamp-[8] max-w-[80ch] text-body whitespace-pre-line text-ink-muted">{detail.description}</p>}
        {/* Task 012: stacco netto (28 px) tra sinossi e stagioni; senza stagioni il blocco sparisce. */}
        <div className="mt-7 empty:hidden">{seasons}</div>
      </div>
    </aside>
  );
}
