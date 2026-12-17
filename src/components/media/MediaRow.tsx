import { Film } from "lucide-react";
import { T } from "@/components/i18n/I18nProvider";
import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

/**
 * Riga orizzontale scorrevole di poster (Trending now, Coming soon): larghezza
 * `poster` (124px su mobile), scroll-snap, sfumatura a destra.
 */
export function MediaRow({ items, badge, emptyText = <T k="media.empty" /> }: { items: MediaCardData[]; badge?: string; emptyText?: React.ReactNode }) {
  if (items.length === 0) return <EmptyState icon={Film} text={emptyText} />;
  return (
    <div className="relative">
      <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto scrollbar-none py-1">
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
