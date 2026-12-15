import Link from "next/link";
import type { ProgressEntry } from "@/server/progress";
import { formatSeconds } from "@/lib/labels";
import { watchHref } from "@/lib/links";
import { CoverImage } from "../media/CoverImage";
import { EmptyState } from "../states/StateBlocks";

/** Barra di avanzamento dell'episodio; senza durata nota resta vuota. */
function ProgressBar({ position, duration }: { position: number; duration: number | null }) {
  const pct = duration ? Math.min(100, Math.round((position / duration) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label="Avanzamento"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="mt-1 h-1 w-full overflow-hidden rounded bg-muted"
    >
      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** "Continua a guardare" (task 006): griglia su almeno due righe, barra di progresso e numero episodio. */
export function ContinueWatchingList({ items }: { items: ProgressEntry[] }) {
  if (items.length === 0) return <EmptyState text="Non hai ancora iniziato nessun episodio." />;
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {items.map((e) => (
        <Link
          key={e.mediaId}
          href={watchHref(e.anilistId, e.episodeNumber)}
          data-testid="continue-item"
          className="block text-sm hover:underline"
        >
          <CoverImage src={e.coverUrl} alt={e.title} />
          <ProgressBar position={e.positionSeconds} duration={e.durationSeconds} />
          <p className="mt-1 line-clamp-2 font-medium">{e.title}</p>
          <p className="text-xs text-muted-foreground">
            Ep. {e.episodeNumber} · {formatSeconds(e.positionSeconds)}
            {e.durationSeconds ? ` / ${formatSeconds(e.durationSeconds)}` : ""}
          </p>
        </Link>
      ))}
    </div>
  );
}
