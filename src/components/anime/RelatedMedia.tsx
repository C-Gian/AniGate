import type { FranchiseItem } from "@/server/anilist/api";
import { MediaCard } from "../media/MediaCard";
import { EmptyState } from "../states/StateBlocks";

const RELATION_LABELS: Record<string, string> = {
  CURRENT: "Titolo attuale",
  SEQUEL: "Sequel",
  PREQUEL: "Prequel",
  SIDE_STORY: "Storia parallela",
  PARENT: "Opera principale",
  ALTERNATIVE: "Alternativa",
  SPIN_OFF: "Spin-off",
  SUMMARY: "Riassunto",
  COMPILATION: "Compilation",
  CONTAINS: "Contiene",
  ADAPTATION: "Adattamento",
  SOURCE: "Opera originale",
  OTHER: "Altro",
};

/** "Stagioni e correlati" (task 006; task 007: fila scorrevole): stagioni, film, special e OVA in ordine cronologico, attuale evidenziato. */
export function FranchiseGrid({ items }: { items: FranchiseItem[] }) {
  if (items.length <= 1) return <EmptyState text="Nessuna altra stagione o titolo collegato." />;
  return (
    <ul className="-mx-1 flex snap-x gap-4 overflow-x-auto scrollbar-none px-1 pt-1 pb-2" data-testid="franchise" aria-label="Stagioni e correlati">
      {items.map((m) => (
        <li key={m.anilistId} className="w-poster-sm shrink-0 snap-start sm:w-poster">
          <MediaCard
            media={m}
            highlighted={m.current}
            align="left"
            sizes="164px"
            note={[RELATION_LABELS[m.relation] ?? m.relation, m.startDate?.slice(0, 4)].filter(Boolean).join(" · ")}
          />
        </li>
      ))}
    </ul>
  );
}
