import { Film } from "lucide-react";
import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

/**
 * Riga orizzontale scorrevole di poster (Trending now, Coming soon): larghezza
 * `poster` (124px su mobile), scroll-snap, sfumatura a destra.
 */
export function MediaRow({ items, badge, emptyText = "Nessun titolo." }: { items: MediaCardData[]; badge?: string; emptyText?: string }) {
  if (items.length === 0) return <EmptyState icon={Film} text={emptyText} />;
  return (
    <div className="relative">
      <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto scrollbar-none py-1" aria-label="Titoli">
        {items.map((m) => (
          <li key={m.anilistId} className="w-poster-sm shrink-0 snap-start sm:w-poster">
            <MediaCard media={m} badge={badge} sizes="(min-width: 640px) 164px, 124px" />
          </li>
        ))}
      </ul>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 -right-px w-18 bg-linear-to-r from-transparent to-background" />
    </div>
  );
}
