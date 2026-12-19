import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";

/** Cornice a tutta larghezza sotto l'header flottante, usata anche negli stati di caricamento. */
export const HERO_BLEED =
  "relative isolate -mx-gutter -mt-[calc(var(--spacing-header)+2.25rem)] overflow-hidden h-[34rem] sm:h-[clamp(610px,42vw,940px)]";

export function HeroFrame({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn(HERO_BLEED, "bg-surface-100")}>
      <div className={cn(CONTAINER, "h-full", centered && "flex items-center justify-center pt-header")}>{children}</div>
    </div>
  );
}
