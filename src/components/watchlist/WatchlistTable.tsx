import { Bookmark } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WATCHLIST_LABELS, type WatchlistEntry, type WatchlistState } from "@/server/watchlist";
import { formatDateTime } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

/** Puntino di stato (colori del design), sempre accanto al nome dello stato. */
const DOT: Record<WatchlistState, string> = { watching: "bg-brand", completed: "bg-success", planning: "bg-info", dropped: "bg-danger" };

export function WatchlistTable({ items }: { items: WatchlistEntry[] }) {
  if (items.length === 0) return <EmptyState icon={Bookmark} text="La watchlist è vuota per questo stato." />;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface-100">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Titolo</TableHead>
            <TableHead>Stato</TableHead>
            <TableHead>Aggiunto</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((e) => (
            <TableRow key={e.mediaId} data-testid="watchlist-row">
              <TableCell>
                <Link href={`/anime/${e.anilistId}`} className="font-semibold text-ink transition-colors hover:text-brand">
                  {e.title}
                </Link>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className="text-ink">
                  <span aria-hidden className={`size-1.5 rounded-full ${DOT[e.state]}`} />
                  {WATCHLIST_LABELS[e.state]}
                </Badge>
              </TableCell>
              <TableCell className="font-mono text-ink-muted">{formatDateTime(e.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
