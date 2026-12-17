import { Badge } from "@/components/ui/badge";
import type { MediaDetailData } from "@/server/anilist/types";
import { getI18n } from "@/i18n/server";
import { CoverImage } from "../media/CoverImage";

/**
 * Scheda della pagina player (task 006; task 007: a tutta larghezza sotto il player): copertina, badge
 * formato e stato, titolo, episodio corrente, sinossi e dati. `actions`
 * ospita il menu "Aggiungi alla lista".
 */
export async function AnimeInfo({ detail, episode, actions }: { detail: MediaDetailData; episode: number; actions: React.ReactNode }) {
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
    <aside className="grid gap-6 rounded-lg border border-line bg-surface-100 p-5 sm:grid-cols-[var(--spacing-rail-left)_minmax(0,1fr)] sm:p-6" aria-label={t("info.label")}>
      <div className="mx-auto w-40 sm:w-full">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} className="rounded-md shadow-card" />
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
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          {detail.nextEpisode && (
            <p className="text-body-sm text-ink-muted">
              {t("info.nextEpisode", { n: detail.nextEpisode.episode, date: f.dateTime(detail.nextEpisode.airingAt) })}
            </p>
          )}
        </div>
        {detail.description && <p className="line-clamp-[8] max-w-[75ch] text-body whitespace-pre-line text-ink-muted">{detail.description}</p>}
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">
          {facts.map(([k, v]) => (
            <div key={k} className="bg-surface-100 px-4 py-3">
              <dt className="text-overline text-ink-subtle uppercase">{k}</dt>
              <dd className="mt-1 truncate text-body-sm font-semibold text-ink" title={v}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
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
