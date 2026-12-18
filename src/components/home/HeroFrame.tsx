import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";

/**
 * Cornice del carousel (task 007): sotto l'header flottante (risale di
 * header + margini). Task 012: da bordo a bordo della finestra (esce dal
 * margine laterale `gutter` della pagina). Da 640 px in su altezza fissa
 * che segue la larghezza (36vw, tra 520 e 860 px; niente `aspect-ratio`,
 * che con l'altezza massima stringeva anche la larghezza). Sotto i 640 px
 * l'altezza segue il contenuto: immagine corta in alto e testo sotto.
 * Contiene il carousel, il suo skeleton o il suo errore.
 */
export const HERO_BLEED =
  "relative isolate -mx-gutter -mt-[calc(var(--spacing-header)+2.25rem)] overflow-hidden sm:h-[clamp(520px,36vw,860px)]";

/** Altezza dell'hero sotto i 640 px quando non c'è il carousel (skeleton, errore). */
const PHONE_HEIGHT = "max-sm:h-[38rem]";

export function HeroFrame({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <div className={cn(HERO_BLEED, PHONE_HEIGHT, "bg-surface-100")}>
      <div className={cn(CONTAINER, "h-full", centered && "flex items-center justify-center pt-header")}>{children}</div>
    </div>
  );
}
