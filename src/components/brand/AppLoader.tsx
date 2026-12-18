import { T } from "@/components/i18n/I18nProvider";
import { cn } from "@/lib/utils";

/**
 * Loader ufficiale (task 010): il logo animato di `docs/brand/loader.svg`,
 * copiato da `pnpm icons` in `public/brand/`. Si usa dove si aspetta senza un
 * layout da mostrare (avvio a freddo della home, buffering del player, azioni
 * lunghe); il contenuto delle pagine ha i suoi skeleton (task 009).
 *
 * È un'immagine (`<img>` di un file locale): le animazioni SMIL girano lo
 * stesso e la CSP con nonce non c'entra (niente script né stili inline,
 * `img-src 'self'`). Con `prefers-reduced-motion` il `<picture>` sceglie la
 * versione ferma dello stesso disegno.
 * `withName`: "AniGate" sotto il logo, come il wordmark dell'header.
 */
export function AppLoader({
  size = 64,
  withName = false,
  className,
}: {
  size?: number;
  withName?: boolean;
  className?: string;
}) {
  return (
    <span role="status" className={cn("inline-flex flex-col items-center justify-center gap-3", className)} data-testid="app-loader">
      <picture className="shrink-0">
        <source srcSet="/brand/loader-static.svg" media="(prefers-reduced-motion: reduce)" />
        {/* <img> e non next/image: un SVG animato va servito così com'è. */}
        <img src="/brand/loader.svg" alt="" width={size} height={size} draggable={false} className="select-none" />
      </picture>
      {withName && (
        <span aria-hidden className="text-title-lg leading-none font-extrabold tracking-[-0.02em] text-ink">
          Ani<span className="text-brand">Gate</span>
        </span>
      )}
      <span className="sr-only">
        <T k="loading.generic" />
      </span>
    </span>
  );
}
