import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";

/**
 * Cornice del carousel (task 007): a tutta larghezza della finestra, sotto
 * l'header flottante (risale di header + margini), 640px su desktop, 580
 * tablet, 600 mobile. Contiene il carousel, il suo skeleton o il suo errore.
 */
export const HERO_BLEED =
  "relative isolate -mt-[calc(var(--spacing-header)+2.25rem)] mx-[calc(50%-50vw)] h-[600px] overflow-hidden sm:h-[580px] lg:h-[640px]";

export function HeroFrame({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn(HERO_BLEED, "bg-surface-100")}>
      <div className={cn(CONTAINER, "h-full", centered && "flex items-center justify-center pt-header")}>{children}</div>
    </div>
  );
}
