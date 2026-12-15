import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

export function MediaGrid({ items, emptyText = "Nessun titolo." }: { items: MediaCardData[]; emptyText?: string }) {
  if (items.length === 0) return <EmptyState text={emptyText} />;
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {items.map((m) => (
        <MediaCard key={m.anilistId} media={m} />
      ))}
    </div>
  );
}
