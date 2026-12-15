import { Star } from "lucide-react";
import { formatScore } from "@/lib/labels";

/** Punteggio AniList in decimi (es. 7.9). */
export function ScoreBadge({ score }: { score: number | null }) {
  if (!score) return null;
  return (
    <span data-testid="score" className="inline-flex items-center gap-0.5 text-xs" aria-label={`Punteggio ${formatScore(score)}`}>
      <Star aria-hidden className="size-3" />
      {formatScore(score)}
    </span>
  );
}
