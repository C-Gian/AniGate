import Link from "next/link";
import type { AiringItem } from "@/server/anilist/types";
import { formatDateTime } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function AiringList({ items }: { items: AiringItem[] }) {
  if (items.length === 0) return <EmptyState text="Nessuna uscita nei prossimi 7 giorni." />;
  return (
    <ul className="divide-y text-sm">
      {items.map((a) => (
        <li key={`${a.media.anilistId}-${a.episode}`} className="flex justify-between gap-4 py-1.5">
          <Link href={`/anime/${a.media.anilistId}`} className="hover:underline">
            {a.media.title} — ep. {a.episode}
          </Link>
          <time dateTime={a.airingAt} className="shrink-0 text-muted-foreground">
            {formatDateTime(a.airingAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}
