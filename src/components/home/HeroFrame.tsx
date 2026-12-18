import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";

/**
 * Cornice del carousel (task 007): a tutta larghezza della finestra, sotto
 * l'header flottante (risale di header + margini). Task 011: da 640 px in su
 * proporzione 3:1 (il banner AniList, circa 19:4, non viene ingrandito troppo)
 * con altezza tra 520 px (560 su desktop, spazio per i testi) e 600 px; sotto
 * i 640 px 600 px fissi. Contiene il carousel, il suo skeleton o il suo errore.
 */
export const HERO_BLEED =
  "relative isolate -mt-[calc(var(--spacing-header)+2.25rem)] mx-[calc(50%-50vw)] h-[600px] overflow-hidden sm:h-auto sm:aspect-[3/1] sm:min-h-[520px] sm:max-h-[600px] lg:min-h-[560px]";

export function HeroFrame({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn(HERO_BLEED, "bg-surface-100")}>
      <div className={cn(CONTAINER, "h-full", centered && "flex items-center justify-center pt-header")}>{children}</div>
    </div>
  );
}
