import Link from "next/link";
import type { ProgressEntry } from "@/server/progress";
import { formatSeconds } from "@/lib/labels";
import { CoverImage } from "../media/CoverImage";
import { EmptyState } from "../states/StateBlocks";

export function ContinueWatchingList({ items }: { items: ProgressEntry[] }) {
  if (items.length === 0) return <EmptyState text="Non hai ancora iniziato nessun episodio." />;
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {items.map((e) => (
        <Link
          key={e.mediaId}
          href={`/watch/${e.anilistId}/${e.episodeNumber}`}
          data-testid="continue-item"
          className="block text-sm hover:underline"
        >
          <CoverImage src={e.coverUrl} alt={e.title} />
          <p className="mt-1 line-clamp-2 font-medium">{e.title}</p>
          <p className="text-xs text-muted-foreground">
            Ep. {e.episodeNumber} · {formatSeconds(e.positionSeconds)}
          </p>
        </Link>
      ))}
    </div>
  );
}
