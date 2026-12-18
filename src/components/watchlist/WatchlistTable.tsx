import { Bookmark } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { CoverImage } from "@/components/media/CoverImage";
import { LinkToTotally } from "@/components/watchlist/LinkToTotally";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WATCHLIST_LABEL_KEYS, type WatchlistState } from "@/lib/watchlist-states";
import type { WatchlistRow } from "@/server/watchlist";
import { EmptyState } from "../states/StateBlocks";
import { LazyAnimeLink } from "./LazyAnimeLink";

/** Puntino di stato (colori del design), sempre accanto al nome dello stato. */
export const STATE_DOT: Record<WatchlistState, string> = {
  watching: "bg-brand",
  planning: "bg-info",
  completed: "bg-success",
  onhold: "bg-warning",
  dropped: "bg-danger",
};

/**
 * Righe di una pagina della Watchlist (task 014): solo i dati della libreria
 * To:Tally (titolo, copertina TMDB via server, stato, ultima attività). Il link
 * all'anime AniList si risolve dopo, solo per le righe visibili.
 */
export async function WatchlistTable({ rows }: { rows: WatchlistRow[] }) {
  const { t, f } = await getI18n();
  if (rows.length === 0) return <EmptyState icon={Bookmark} text={t("watchlist.empty")} />;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface-100">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-14">{t("watchlist.cover")}</TableHead>
            <TableHead>{t("table.title")}</TableHead>
            <TableHead>{t("table.state")}</TableHead>
            <TableHead>{t("watchlist.lastActivity")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((e) => (
            <TableRow key={e.key} data-testid="watchlist-row">
              <TableCell>
                <span className="block w-10 overflow-hidden rounded-xs">
                  <CoverImage src={e.artworkUrl} alt="" width={40} />
                </span>
              </TableCell>
              <TableCell>
                <LazyAnimeLink externalId={e.externalId} anilistId={e.anilistId} title={e.title} />
                {e.extraOnly && e.anilistId && (
                  <span className="ml-2">
                    <LinkToTotally anilistId={e.anilistId} query={e.title} extraOnly manual={null} testId={`totally-link-${e.anilistId}`} />
                  </span>
                )}
              </TableCell>
              <TableCell>
                <Badge variant="outline" className="text-ink">
                  <span aria-hidden className={`size-1.5 rounded-full ${STATE_DOT[e.state]}`} />
                  {t(WATCHLIST_LABEL_KEYS[e.state])}
                </Badge>
              </TableCell>
              <TableCell className="whitespace-nowrap text-ink-muted">{e.lastActivityAt ? f.dateTime(e.lastActivityAt) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
