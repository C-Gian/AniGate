import Image from "next/image";

/** Copertina via next/image (il browser chiede solo /_next/image su localhost). */
export function CoverImage({ src, alt, width = 160 }: { src: string | null; alt: string; width?: number }) {
  const height = Math.round(width * 1.42);
  return (
    <Image
      src={src ?? "/cover-placeholder.svg"}
      alt={alt}
      width={width}
      height={height}
      sizes={`${width}px`}
      className="h-auto w-full rounded-sm bg-muted object-cover"
    />
  );
}
