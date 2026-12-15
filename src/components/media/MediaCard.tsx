import Link from "next/link";
import type { MediaCardData } from "@/server/anilist/types";
import { FORMAT_LABELS, label } from "@/lib/labels";
import { CoverImage } from "./CoverImage";

export function MediaCard({ media, note }: { media: MediaCardData; note?: string }) {
  return (
    <Link href={`/anime/${media.anilistId}`} data-testid="media-card" className="block text-sm hover:underline">
      <CoverImage src={media.coverUrl} alt={media.title} />
      <p className="mt-1 line-clamp-2 font-medium">{media.title}</p>
      <p className="text-xs text-muted-foreground">
        {note ??
          [label(FORMAT_LABELS, media.format), media.seasonYear, media.episodes ? `${media.episodes} ep.` : null]
            .filter(Boolean)
            .join(" · ")}
      </p>
    </Link>
  );
}
