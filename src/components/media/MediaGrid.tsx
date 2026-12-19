import { Film } from "lucide-react";
import { T } from "@/components/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import type { MediaCardData } from "@/server/anilist/types";
import { EmptyState } from "../states/StateBlocks";
import { MediaCard } from "./MediaCard";

type Columns = "fill" | "7";

export function mediaGridClass(columns: Columns): string {
  return cn(
    "grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-6 sm:gap-x-4",
    columns === "7"
      ? "sm:grid-cols-[repeat(auto-fill,minmax(max(9.5rem,calc((100%_-_6rem)/7)),1fr))]"
      : "sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]",
  );
}

/**
 * Griglia di poster. Task 012: il numero di colonne segue la larghezza
 * (`auto-fill`, card larghe almeno 6.5rem su telefono, cioè 3 colonne, e
 * 9.5rem dopo; i rem crescono con la scala dell'interfaccia), così a 2560 px
 * non restano spazi vuoti. `columns="7"` (consigliati, al massimo 7 titoli):
 * mai più di 7 colonne, che allargandosi riempiono la riga.
 */
export function MediaGrid({
  items,
  emptyText = <T k="media.empty" />,
  columns = "fill",
  align = "center",
}: {
  items: MediaCardData[];
  emptyText?: React.ReactNode;
  columns?: Columns;
  align?: "center" | "left";
}) {
  if (items.length === 0) return <EmptyState icon={Film} text={emptyText} />;
  return (
    <div className={mediaGridClass(columns)}>
      {items.map((m) => (
        <MediaCard key={m.anilistId} media={m} align={align} />
      ))}
    </div>
  );
}
