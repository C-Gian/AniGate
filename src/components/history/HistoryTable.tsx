import { History, Play } from "lucide-react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ProgressEntry } from "@/server/progress";
import { formatDateTime, formatSeconds } from "@/lib/labels";
import { EmptyState } from "../states/StateBlocks";

export function HistoryTable({ items }: { items: ProgressEntry[] }) {
  if (items.length === 0) return <EmptyState icon={History} text="Nessun episodio visto." />;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface-100">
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
                <Link href={`/anime/${e.anilistId}`} className="font-semibold text-ink transition-colors hover:text-brand">
                  {e.title}
                </Link>
              </TableCell>
              <TableCell>
                <Link
                  href={`/watch/${e.anilistId}/${e.episodeNumber}`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-200 px-2.5 font-mono text-caption font-semibold text-ink transition-colors hover:bg-brand hover:text-on-brand"
                >
                  <Play aria-hidden className="size-3 fill-current" />
                  {e.episodeNumber}
                </Link>
              </TableCell>
              <TableCell className="font-mono text-ink-muted">{formatSeconds(e.positionSeconds)}</TableCell>
              <TableCell className="font-mono text-ink-muted">{formatDateTime(e.updatedAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
