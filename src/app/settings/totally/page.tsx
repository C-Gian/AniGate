import { Calculator, RefreshCw } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { AutoRefresh } from "@/components/settings/AutoRefresh";
import { EmptyState, ErrorState, InlineMessage } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WatchlistPager } from "@/components/watchlist/WatchlistPager";
import { getI18n } from "@/i18n/server";
import type { MessageKey } from "@/i18n";
import { animeHref } from "@/lib/links";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import {
  cachedMapping,
  cachedReverse,
  lazyPendingHas,
  mappingRunning,
  reverseRunning,
  type MappedEpisode,
  type Mapping,
  type MappingStatus,
} from "@/server/totally/mapping";
import { LibraryChangedError, watchlistPage } from "@/server/watchlist";
import { computeMappingAction, computeMappingPageAction } from "../../_actions";

export const metadata = { title: "To:Tally" };

const PATH = "/settings/totally";
const DOT: Record<MappingStatus, string> = { green: "bg-success", yellow: "bg-warning", red: "bg-danger" };
const STATUS_LABEL: Record<MappingStatus, MessageKey> = { green: "mapping.green", yellow: "mapping.yellow", red: "mapping.red" };

type Range = { from: number; to: number; season: number; epFrom: number; epTo: number };

/** Episodi consecutivi (AniList +1 e TMDB +1 nella stessa stagione) in un solo intervallo. */
function ranges(episodes: MappedEpisode[]): Range[] {
  const out: Range[] = [];
  for (const e of [...episodes].sort((a, b) => a.anilist - b.anilist)) {
    const last = out.at(-1);
    if (last && e.anilist === last.to + 1 && e.season === last.season && e.episode === last.epTo + 1) {
      last.to = e.anilist;
      last.epTo = e.episode;
    } else out.push({ from: e.anilist, to: e.anilist, season: e.season, epFrom: e.episode, epTo: e.episode });
  }
  return out;
}

type Row = {
  externalId: string;
  title: string;
  /** Titolo AniList: id, negativo (null) o non calcolato (undefined). */
  anilistId: number | null | undefined;
  mapping: Mapping | undefined;
  running: boolean;
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * "Controlla traduzione" (task 013, blocco H; task 014): stessa paginazione
 * della Watchlist (50 per pagina, una chiamata alla libreria per pagina). Per
 * ogni riga la traduzione in cache se c'è, altrimenti "non calcolata" con
 * "Calcola"; "Calcola questa pagina" la mette nella coda lazy. La pagina non
 * calcola nulla da sola: si apre sempre subito. Nessuna scrittura su To:Tally.
 */
export default async function TotallyMappingPage({ searchParams }: Props) {
  const user = await requireUser();
  const sp = await searchParams;
  const cursor = one(sp.cursor)?.slice(0, 500) || undefined;
  const pageNumber = Math.min(10_000, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const { t } = await getI18n();
  const r = await attempt(() => watchlistPage(user, { page: pageNumber, cursor }));
  if (!r.ok && r.cause instanceof LibraryChangedError) redirect(`${PATH}?changed=1`);

  const rows: Row[] = [];
  if (r.ok) {
    for (const e of r.value.rows) {
      if (!e.externalId) continue; // extra-watchlist: senza TMDB, niente da tradurre
      const reverse = cachedReverse(e.externalId)?.anilistId;
      const mapping = typeof reverse === "number" ? cachedMapping(reverse) : undefined;
      const running = lazyPendingHas(e.externalId) || reverseRunning(e.externalId) || (typeof reverse === "number" && mappingRunning(reverse));
      rows.push({ externalId: e.externalId, title: e.title, anilistId: reverse, mapping, running });
    }
  }
  const missing = rows.filter((row) => row.anilistId === undefined || (typeof row.anilistId === "number" && !row.mapping));
  const anyRunning = rows.some((row) => row.running);

  return (
    <div className="space-y-6">
      <PageHeader title={t("mapping.title")} description={t("mapping.description")} />
      {one(sp.changed) === "1" && (
        <InlineMessage kind="ok" className="text-ink-muted">
          {t("watchlist.changed")}
        </InlineMessage>
      )}
      {anyRunning && <AutoRefresh />}
      {!r.ok && <ErrorState detail={r.error} />}
      {r.ok && rows.length === 0 && <EmptyState text={t("mapping.empty")} />}
      {rows.length > 0 && (
        <>
          {missing.length > 0 && (
            <form action={computeMappingPageAction} className="flex flex-wrap items-center gap-3">
              {missing.map((row) => (
                <input key={row.externalId} type="hidden" name="externalId" value={row.externalId} />
              ))}
              <Button type="submit" variant="soft" data-testid="mapping-compute-page">
                <Calculator aria-hidden /> {t("mapping.computePage")} ({missing.length})
              </Button>
              <span className="text-caption text-ink-subtle">{t("mapping.computePageHint")}</span>
            </form>
          )}
          <div className="overflow-x-auto rounded-lg border border-line bg-surface-100">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("table.title")}</TableHead>
                  <TableHead>{t("mapping.anilist")}</TableHead>
                  <TableHead>{t("mapping.tmdb")}</TableHead>
                  <TableHead>{t("mapping.ranges")}</TableHead>
                  <TableHead>{t("mapping.state")}</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ externalId, title, anilistId, mapping, running }) => {
                  const computed = anilistId === null || mapping !== undefined;
                  return (
                    <TableRow key={externalId} data-testid="mapping-row">
                      <TableCell>
                        {typeof anilistId === "number" ? (
                          <Link href={animeHref(anilistId)} className="font-semibold text-ink transition-colors hover:text-brand">
                            {title}
                          </Link>
                        ) : (
                          <span className="font-semibold text-ink">{title}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-ink-muted tabular-nums">{typeof anilistId === "number" ? anilistId : "—"}</TableCell>
                      <TableCell className="text-ink-muted">{externalId}</TableCell>
                      <TableCell className="text-body-sm text-ink-muted">
                        {mapping &&
                          ranges(mapping.episodes).map((x) => (
                            <span key={x.from} className="block">
                              {x.from === x.to ? t("mapping.rangeOne", { from: x.from, season: x.season, epFrom: x.epFrom }) : t("mapping.range", x)}
                            </span>
                          ))}
                        {mapping && mapping.unmatched.length > 0 && <span className="block text-warning">{t("mapping.unmatched", { list: mapping.unmatched.join(", ") })}</span>}
                      </TableCell>
                      <TableCell className="text-body-sm">
                        {running ? (
                          <span className="text-ink-muted">{t("mapping.computing")}</span>
                        ) : mapping ? (
                          <>
                            <span className="flex items-center gap-2 font-semibold text-ink">
                              <span aria-hidden className={`size-2 rounded-full ${DOT[mapping.status]}`} />
                              {t(STATUS_LABEL[mapping.status])}
                            </span>
                            <span className="mt-0.5 block text-caption text-ink-subtle">{t(`mapping.reason.${mapping.reason}`)}</span>
                          </>
                        ) : anilistId === null ? (
                          <span className="text-ink-muted">{t("mapping.noAnilist")}</span>
                        ) : (
                          <span className="text-ink-subtle">{t("mapping.notComputed")}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <form action={computeMappingAction}>
                          <input type="hidden" name="externalId" value={externalId} />
                          {computed && <input type="hidden" name="refresh" value="1" />}
                          <Button
                            type="submit"
                            variant="ghost"
                            size="icon"
                            disabled={running}
                            aria-label={`${computed ? t("mapping.recalc") : t("mapping.compute")} (${title})`}
                            title={computed ? t("mapping.recalc") : t("mapping.compute")}
                          >
                            {computed ? <RefreshCw aria-hidden /> : <Calculator aria-hidden />}
                          </Button>
                        </form>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      {r.ok && <WatchlistPager base={{}} page={r.value.page} nextCursor={r.value.nextCursor} path={PATH} />}
    </div>
  );
}
