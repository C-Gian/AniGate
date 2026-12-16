import Image from "next/image";
import { cn } from "@/lib/utils";

/** Copertina via next/image (il browser chiede solo /_next/image su localhost). Lazy: si carica quando entra nello schermo. */
export function CoverImage({ src, alt, width = 160, className }: { src: string | null; alt: string; width?: number; className?: string }) {
  const height = Math.round(width * 1.42);
  return (
    <Image
      src={src ?? "/cover-placeholder.svg"}
      alt={alt}
      width={width}
      height={height}
      sizes={`${width}px`}
      className={cn("h-auto w-full rounded-sm bg-surface-200 object-cover", className)}
    />
  );
}

/** Immagine che riempie il contenitore (posizionato), con fondo neutro mentre carica. Lazy fuori dallo schermo. */
export function ArtImage({ src, alt = "", sizes, className }: { src: string | null; alt?: string; sizes: string; className?: string }) {
  return (
    <Image
      src={src ?? "/cover-placeholder.svg"}
      alt={alt}
      fill
      sizes={sizes}
      loading="lazy"
      className={cn("bg-surface-200 object-cover", className)}
    />
  );
}
