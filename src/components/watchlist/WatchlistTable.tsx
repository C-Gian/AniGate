import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WATCHLIST_LABELS, type WatchlistEntry } from "@/server/watchlist";
import { formatDateTime } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function WatchlistTable({ items }: { items: WatchlistEntry[] }) {
  if (items.length === 0) return <EmptyState text="La watchlist è vuota per questo stato." />;
  return (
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
              <Link href={`/anime/${e.anilistId}`} className="hover:underline">
                {e.title}
              </Link>
            </TableCell>
            <TableCell>{WATCHLIST_LABELS[e.state]}</TableCell>
            <TableCell>{formatDateTime(e.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
