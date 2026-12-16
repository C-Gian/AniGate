import { Badge } from "@/components/ui/badge";
import type { MediaDetailData } from "@/server/anilist/types";
import { FORMAT_LABELS, STATUS_LABELS, formatDate, formatDateTime, formatScore, label } from "@/lib/labels";
import { CoverImage } from "../media/CoverImage";

/**
 * Scheda della pagina player (task 006; task 007: a tutta larghezza sotto il player): copertina, badge
 * formato e stato, titolo, episodio corrente, sinossi e dati. `actions`
 * ospita il menu "Aggiungi alla lista".
 */
export function AnimeInfo({ detail, episode, actions }: { detail: MediaDetailData; episode: number; actions: React.ReactNode }) {
  const facts: [string, string][] = [
    ["Uscita", formatDate(detail.startDate)],
    ["Episodi", detail.episodes?.toString() ?? (detail.nextEpisode ? `${detail.nextEpisode.episode - 1}+ (in corso)` : "—")],
    ["Punteggio", detail.score ? `${formatScore(detail.score)} / 10` : "—"],
    ["Preferiti", detail.favourites?.toLocaleString("it-IT") ?? "—"],
    ["Studio", detail.studios.join(", ") || "—"],
    ["Durata", detail.duration ? `${detail.duration} min` : "—"],
  ];
  return (
    <aside className="grid gap-6 rounded-lg border border-line bg-surface-100 p-5 sm:grid-cols-[var(--spacing-rail-left)_minmax(0,1fr)] sm:p-6" aria-label="Scheda">
      <div className="mx-auto w-40 sm:w-full">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} className="rounded-md shadow-card" />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="glass" data-testid="format-badge">
            {label(FORMAT_LABELS, detail.format)}
          </Badge>
          <Badge variant={detail.status === "RELEASING" ? "live" : "outline"} data-testid="status-badge">
            {label(STATUS_LABELS, detail.status)}
          </Badge>
          <Badge variant="current" data-testid="current-episode">
            Stai guardando: episodio {episode}
          </Badge>
        </div>
        <h1 className="text-display-lg">{detail.title}</h1>
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          {detail.nextEpisode && (
            <p className="text-body-sm text-ink-muted">
              Prossimo episodio: <span className="font-semibold text-ink">{detail.nextEpisode.episode}</span> —{" "}
              <span className="font-mono">{formatDateTime(detail.nextEpisode.airingAt)}</span>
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
        <ul aria-label="Generi" className="flex flex-wrap gap-1.5">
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
