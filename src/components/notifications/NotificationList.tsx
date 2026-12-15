import Link from "next/link";
import { Button } from "@/components/ui/button";
import { markNotificationSeenAction } from "@/app/_actions";
import type { NotificationEntry } from "@/server/notifications";
import { formatDateTime } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function NotificationList({ items }: { items: NotificationEntry[] }) {
  if (items.length === 0) {
    return <EmptyState text="Nessuna notifica. Arrivano quando esce un episodio di un anime in watchlist." />;
  }
  return (
    <ul className="divide-y text-sm">
      {items.map((n) => (
        <li key={n.id} data-testid="notification" className="flex items-center justify-between gap-4 py-2">
          <div>
            <Link href={`/watch/${n.anilistId}/${n.episodeNumber}`} className={n.seen ? "hover:underline" : "font-semibold hover:underline"}>
              {n.title} — episodio {n.episodeNumber}
            </Link>
            <p className="text-xs text-muted-foreground">Uscito il {formatDateTime(n.airingAt)}</p>
          </div>
          {!n.seen && (
            <form action={markNotificationSeenAction}>
              <input type="hidden" name="id" value={n.id} />
              <Button type="submit" variant="ghost" size="sm">
                Segna come letta
              </Button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
