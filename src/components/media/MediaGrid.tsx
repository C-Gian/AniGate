import { Film } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

/** Griglia di poster (task 007): 6 colonne su desktop (7 nella ricerca), 5 / 4 su tablet, 3 su mobile. */
export function MediaGrid({
  items,
  emptyText = "Nessun titolo.",
  columns = "6",
  align = "center",
}: {
  items: MediaCardData[];
  emptyText?: string;
  columns?: "6" | "7";
  align?: "center" | "left";
}) {
  if (items.length === 0) return <EmptyState icon={Film} text={emptyText} />;
  return (
    <div className={cn("grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-5", columns === "7" ? "xl:grid-cols-7" : "xl:grid-cols-6")}>
      {items.map((m) => (
        <MediaCard key={m.anilistId} media={m} align={align} />
      ))}
    </div>
  );
}
