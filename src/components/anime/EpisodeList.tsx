import Link from "next/link";
import type { EpisodeListItem } from "@/server/episodes";
import { formatSeconds } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function EpisodeList({
  anilistId,
  episodes,
  watched,
}: {
  anilistId: number;
  episodes: EpisodeListItem[];
  watched: Map<number, number>;
}) {
  if (episodes.length === 0) return <EmptyState text="Nessun episodio." />;
  return (
    <ol aria-label="Episodi" className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 md:grid-cols-6">
      {episodes.map((e) => (
        <li key={e.number}>
          <Link
            href={`/watch/${anilistId}/${e.number}`}
            data-testid="episode-link"
            className="block rounded-md border px-2 py-1.5 hover:bg-accent"
          >
            Episodio {e.number}
            {watched.has(e.number) && (
              <span className="block text-xs text-muted-foreground">visto fino a {formatSeconds(watched.get(e.number) ?? 0)}</span>
            )}
          </Link>
        </li>
      ))}
    </ol>
  );
}
