import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProgressEntry } from "@/server/progress";
import { formatDateTime, formatSeconds } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function HistoryTable({ items }: { items: ProgressEntry[] }) {
  if (items.length === 0) return <EmptyState text="Nessun episodio visto." />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Titolo</TableHead>
          <TableHead>Episodio</TableHead>
          <TableHead>Posizione</TableHead>
          <TableHead>Ultima visione</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((e) => (
          <TableRow key={`${e.mediaId}-${e.episodeNumber}`} data-testid="history-row">
            <TableCell>
              <Link href={`/anime/${e.anilistId}`} className="hover:underline">
                {e.title}
              </Link>
            </TableCell>
            <TableCell>
              <Link href={`/watch/${e.anilistId}/${e.episodeNumber}`} className="underline">
                {e.episodeNumber}
              </Link>
            </TableCell>
            <TableCell>{formatSeconds(e.positionSeconds)}</TableCell>
            <TableCell>{formatDateTime(e.updatedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
