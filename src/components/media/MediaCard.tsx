import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { MediaCardData } from "@/server/anilist/types";
import { FORMAT_LABELS, label } from "@/lib/labels";
import { animeHref } from "@/lib/links";
import { CoverImage } from "./CoverImage";
import { ScoreBadge } from "./ScoreBadge";

/**
 * Card di un anime (task 006): copertina, punteggio, n. episodi, titolo, tipo
 * e anno, link alla scheda. `badge` (es. "Presto") e `note` (es. relazione) facoltativi.
 */
export function MediaCard({
  media,
  note,
  badge,
  highlighted = false,
}: {
  media: MediaCardData;
  note?: string;
  badge?: string;
  highlighted?: boolean;
}) {
  return (
    <Link
      href={animeHref(media.anilistId)}
      data-testid="media-card"
      aria-current={highlighted ? "true" : undefined}
      className={`block text-sm hover:underline ${highlighted ? "rounded-md ring-2 ring-ring ring-offset-2 ring-offset-background" : ""}`}
    >
      <div className="relative">
        <CoverImage src={media.coverUrl} alt={media.title} />
        {badge && (
          <Badge className="absolute top-1 left-1" data-testid="card-badge">
            {badge}
          </Badge>
        )}
      </div>
      <p className="mt-1 line-clamp-2 font-medium">{media.title}</p>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <ScoreBadge score={media.score} />
        {media.episodes ? <span data-testid="episodes-count">{media.episodes} ep.</span> : null}
        <span>{[label(FORMAT_LABELS, media.format), media.seasonYear].filter(Boolean).join(" · ")}</span>
      </p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </Link>
  );
}
