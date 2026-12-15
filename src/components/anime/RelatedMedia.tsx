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

/** "Stagioni e correlati" (task 006): stagioni, film, special e OVA in ordine cronologico, attuale evidenziato. */
export function FranchiseGrid({ items }: { items: FranchiseItem[] }) {
  if (items.length <= 1) return <EmptyState text="Nessuna altra stagione o titolo collegato." />;
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6" data-testid="franchise">
      {items.map((m) => (
        <MediaCard
          key={m.anilistId}
          media={m}
          highlighted={m.current}
          note={[RELATION_LABELS[m.relation] ?? m.relation, m.startDate?.slice(0, 4)].filter(Boolean).join(" · ")}
        />
      ))}
    </div>
  );
}
