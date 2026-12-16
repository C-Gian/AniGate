import { BellRing } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { markNotificationSeenAction } from "@/app/_actions";
import type { NotificationEntry } from "@/server/notifications";
import { formatDateTime } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { EmptyState } from "../states/StateBlocks";

/** Elenco notifiche (aspetto task 007): righe in scheda, non lette con puntino accento e sfondo più chiaro. */
export function NotificationList({ items }: { items: NotificationEntry[] }) {
  if (items.length === 0) {
    return <EmptyState icon={BellRing} text="Nessuna notifica. Arrivano quando esce un episodio di un anime in watchlist." />;
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface-100">
      {items.map((n) => (
        <li key={n.id} data-testid="notification" className={cn("flex items-center gap-4 px-4 py-3.5", !n.seen && "bg-surface-200/60")}>
          <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-full", n.seen ? "bg-surface-200 text-ink-subtle" : "bg-brand-soft text-brand")}>
            <BellRing className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <Link
              href={`/watch/${n.anilistId}/${n.episodeNumber}`}
              className={cn("line-clamp-1 text-body transition-colors hover:text-brand", n.seen ? "text-ink-muted" : "font-semibold text-ink")}
            >
              {n.title} — episodio {n.episodeNumber}
            </Link>
            <p className="text-caption text-ink-subtle">
              Uscito il <span className="font-mono">{formatDateTime(n.airingAt)}</span>
            </p>
          </div>
          {!n.seen && (
            <>
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-brand" />
              <form action={markNotificationSeenAction}>
                <input type="hidden" name="id" value={n.id} />
                <Button type="submit" variant="ghost" size="sm">
                  Segna come letta
                </Button>
              </form>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
