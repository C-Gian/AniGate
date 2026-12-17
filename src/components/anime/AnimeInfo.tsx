import { Badge } from "@/components/ui/badge";
import { getI18n } from "@/i18n/server";
import type { MediaDetailData } from "@/server/anilist/types";
import { CoverImage } from "../media/CoverImage";

/**
 * Scheda della pagina player (task 006; task 007: a tutta larghezza sotto il
 * player). Task 009: a sinistra la copertina con sotto i dati (uscita,
 * episodi, punteggio, preferiti, studio, durata); a destra badge, titolo,
 * sinossi, i riquadri di "Stagioni e correlati" (`seasons`, in streaming) e
 * i generi. La lista e il prossimo episodio stanno nella riga sotto il player.
 * `id="info"`: destinazione del pulsante Info del carousel.
 */
export async function AnimeInfo({ detail, episode, seasons }: { detail: MediaDetailData; episode: number; seasons: React.ReactNode }) {
  const { t, f, code } = await getI18n();
  const facts: [string, string][] = [
    [t("info.release"), f.date(detail.startDate)],
    [t("info.episodes"), detail.episodes?.toString() ?? (detail.nextEpisode ? t("info.episodesAiring", { n: detail.nextEpisode.episode - 1 }) : "—")],
    [t("info.score"), detail.score ? `${f.score(detail.score)} / 10` : "—"],
    [t("info.favourites"), detail.favourites != null ? f.number(detail.favourites) : "—"],
    [t("info.studio"), detail.studios.join(", ") || "—"],
    [t("info.duration"), detail.duration ? t("info.minutes", { n: detail.duration }) : "—"],
  ];
  return (
    <aside
      id="info"
      tabIndex={-1}
      className="grid scroll-mt-24 gap-6 rounded-lg border border-line bg-surface-100 p-5 outline-none sm:grid-cols-[248px_minmax(0,1fr)] sm:p-6"
      aria-label={t("info.label")}
      data-testid="info-card"
    >
      <div className="mx-auto w-full max-w-60 space-y-3 sm:max-w-none">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} className="rounded-md shadow-card" />
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line" data-testid="info-facts">
          {facts.map(([k, v]) => (
            <div key={k} className="min-w-0 bg-surface-100 px-3 py-2.5">
              <dt className="text-overline text-ink-subtle uppercase">{k}</dt>
              <dd className="mt-0.5 truncate text-body-sm font-semibold text-ink" title={v}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="glass" data-testid="format-badge">
            {code("format", detail.format)}
          </Badge>
          <Badge variant={detail.status === "RELEASING" ? "live" : "outline"} data-testid="status-badge">
            {code("status", detail.status)}
          </Badge>
          <Badge variant="current" data-testid="current-episode">
            {t("info.watching", { n: episode })}
          </Badge>
        </div>
        <h1 className="text-display-lg">{detail.title}</h1>
        {detail.description && <p className="line-clamp-[8] max-w-[75ch] text-body whitespace-pre-line text-ink-muted">{detail.description}</p>}
        {seasons}
        <ul aria-label={t("info.genres")} className="flex flex-wrap gap-1.5">
          {detail.genres.map((g) => (
            <li key={g}>
              <span className="inline-flex h-7 items-center rounded-full border border-line bg-surface-200 px-3 text-caption font-semibold text-ink-muted">
                {g}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
