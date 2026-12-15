import type { MediaDetailData } from "@/server/anilist/types";
import { MediaCard } from "../media/MediaCard";
import { EmptyState } from "../states/StateBlocks";

const RELATION_LABELS: Record<string, string> = {
  SEQUEL: "Sequel",
  PREQUEL: "Prequel",
  SIDE_STORY: "Storia parallela",
  PARENT: "Opera principale",
  ALTERNATIVE: "Alternativa",
  SPIN_OFF: "Spin-off",
  SUMMARY: "Riassunto",
  OTHER: "Altro",
};

export function RelationsGrid({ relations }: { relations: MediaDetailData["relations"] }) {
  if (relations.length === 0) return <EmptyState text="Nessuna relazione." />;
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {relations.map((r) => (
        <MediaCard key={`${r.relationType}-${r.media.anilistId}`} media={r.media} note={RELATION_LABELS[r.relationType] ?? r.relationType} />
      ))}
    </div>
  );
}
