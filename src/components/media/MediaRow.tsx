import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

/** Riga orizzontale scorrevole di card (Trending now, Coming soon). */
export function MediaRow({ items, badge, emptyText = "Nessun titolo." }: { items: MediaCardData[]; badge?: string; emptyText?: string }) {
  if (items.length === 0) return <EmptyState text={emptyText} />;
  return (
    <ul className="flex snap-x gap-3 overflow-x-auto pb-2" aria-label="Titoli">
      {items.map((m) => (
        <li key={m.anilistId} className="w-32 shrink-0 snap-start">
          <MediaCard media={m} badge={badge} />
        </li>
      ))}
    </ul>
  );
}
