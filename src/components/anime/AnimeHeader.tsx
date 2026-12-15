import { Badge } from "@/components/ui/badge";
import type { MediaDetailData } from "@/server/anilist/types";
import { FORMAT_LABELS, SEASON_LABELS, STATUS_LABELS, formatDateTime, label } from "@/lib/labels";
import { CoverImage } from "../media/CoverImage";

export function AnimeHeader({ detail }: { detail: MediaDetailData }) {
  const facts: [string, string][] = [
    ["Formato", label(FORMAT_LABELS, detail.format)],
    ["Stato", label(STATUS_LABELS, detail.status)],
    ["Stagione", detail.season ? `${label(SEASON_LABELS, detail.season)} ${detail.seasonYear ?? ""}` : "—"],
    ["Episodi", detail.episodes?.toString() ?? "—"],
    ["Durata", detail.duration ? `${detail.duration} min` : "—"],
    ["Inizio", detail.startDate ?? "—"],
    ["Studio", detail.studios.join(", ") || "—"],
    ["Punteggio", detail.score ? `${detail.score}/100` : "—"],
  ];
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <div className="w-40 shrink-0">
        <CoverImage src={detail.coverUrl} alt={detail.title} />
      </div>
      <div className="space-y-3">
        <h1 className="text-xl font-semibold">{detail.title}</h1>
        <ul aria-label="Generi" className="flex flex-wrap gap-1">
          {detail.genres.map((g) => (
            <li key={g}>
              <Badge variant="secondary">{g}</Badge>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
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
        {detail.description && <p className="max-w-3xl whitespace-pre-line text-sm">{detail.description}</p>}
      </div>
    </div>
  );
}
