import { Bookmark } from "lucide-react";
import { getI18n } from "@/i18n/server";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WATCHLIST_LABELS, type WatchlistEntry, type WatchlistState } from "@/server/watchlist";
import { EmptyState } from "../states/StateBlocks";

/** Puntino di stato (colori del design), sempre accanto al nome dello stato. */
const DOT: Record<WatchlistState, string> = { watching: "bg-brand", completed: "bg-success", planning: "bg-info", dropped: "bg-danger" };

export async function WatchlistTable({ items }: { items: WatchlistEntry[] }) {
  const { t, f } = await getI18n();
  if (items.length === 0) return <EmptyState icon={Bookmark} text={t("watchlist.empty")} />;
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface-100">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("table.title")}</TableHead>
            <TableHead>{t("table.state")}</TableHead>
            <TableHead>{t("table.added")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((e) => (
            <TableRow key={e.mediaId} data-testid="watchlist-row">
              <TableCell>
                <Link href={`/anime/${e.anilistId}`} className="font-semibold text-ink transition-colors hover:text-brand">
                  {e.title}
                </Link>
                {e.onHold && <span className="ml-2 text-caption text-ink-subtle">{t("totally.onHold")}</span>}
                {e.extraOnly && <span className="ml-2 text-caption text-ink-subtle">{t("totally.onlyAniGate")}</span>}
              </TableCell>
              <TableCell>
                <Badge variant="outline" className="text-ink">
                  <span aria-hidden className={`size-1.5 rounded-full ${DOT[e.state]}`} />
                  {WATCHLIST_LABELS[e.state]}
                </Badge>
              </TableCell>
              <TableCell className="text-ink-muted">{e.createdAt ? f.dateTime(e.createdAt) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
