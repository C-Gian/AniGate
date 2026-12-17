"use client";

import { Star } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { cn } from "@/lib/utils";

/**
 * Punteggio AniList in decimi (es. 7.9), stella `rank-gold`. `glass` per
 * stare sopra una copertina, `inline` dentro una riga di testo.
 */
export function ScoreBadge({ score, variant = "inline", className }: { score: number | null; variant?: "inline" | "glass"; className?: string }) {
  const { t, f } = useI18n();
  if (!score) return null;
  return (
    <span
      data-testid="score"
      aria-label={t("media.scoreLabel", { score: f.score(score) })}
      className={cn(
        "inline-flex items-center gap-1 font-bold tabular-nums",
        variant === "glass" ? "glass h-[22px] rounded-full px-2 text-[11px] leading-none text-ink" : "text-body-sm text-ink",
        className,
      )}
    >
      <Star aria-hidden className={cn("fill-rank-gold text-rank-gold", variant === "glass" ? "size-3" : "size-3.5")} />
      {f.score(score)}
    </span>
  );
}
