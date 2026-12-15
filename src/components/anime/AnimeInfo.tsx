import { Badge } from "@/components/ui/badge";
import type { MediaDetailData } from "@/server/anilist/types";
import { FORMAT_LABELS, STATUS_LABELS, formatDate, formatDateTime, formatScore, label } from "@/lib/labels";
import { CoverImage } from "../media/CoverImage";

/**
 * Colonna sinistra della pagina scheda/player (task 006): copertina, badge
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
    <aside className="space-y-3" aria-label="Scheda">
      <div className="mx-auto w-40 lg:w-full">
        <CoverImage src={detail.coverUrl} alt={detail.title} width={240} />
      </div>
      <div className="flex flex-wrap gap-1">
        <Badge variant="secondary" data-testid="format-badge">
          {label(FORMAT_LABELS, detail.format)}
        </Badge>
        <Badge variant="outline" data-testid="status-badge">
          {label(STATUS_LABELS, detail.status)}
        </Badge>
      </div>
      <h1 className="text-lg font-semibold">{detail.title}</h1>
      <p className="text-sm" data-testid="current-episode">
        Stai guardando: episodio {episode}
      </p>
      {actions}
      {detail.description && <p className="line-clamp-[12] whitespace-pre-line text-sm text-muted-foreground">{detail.description}</p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {detail.nextEpisode && (
        <p className="text-sm">
          Prossimo episodio: {detail.nextEpisode.episode} — {formatDateTime(detail.nextEpisode.airingAt)}
        </p>
      )}
      <ul aria-label="Generi" className="flex flex-wrap gap-1">
        {detail.genres.map((g) => (
          <li key={g}>
            <Badge variant="secondary">{g}</Badge>
          </li>
        ))}
      </ul>
    </aside>
  );
}
