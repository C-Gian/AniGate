import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { CoverImage } from "@/components/media/CoverImage";
import { EmptyState, ErrorState } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LinkToTotally } from "@/components/watchlist/LinkToTotally";
import { WatchlistPager } from "@/components/watchlist/WatchlistPager";
import { getI18n } from "@/i18n/server";
import { animeHref } from "@/lib/links";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import type { MappedEpisode } from "@/server/totally/mapping";
import { linkProblems } from "@/server/watchlist";
import { recomputeMappingAction } from "../../_actions";

export const metadata = { title: "To:Tally" };

const PATH = "/settings/totally";
const PAGE_SIZE = 50;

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

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * "Titoli da collegare" (task 015, punto 4; prima "Controlla traduzione"):
 * solo i titoli con un problema, 50 per pagina. "Non collegato a To:Tally"
 * (extra-watchlist) con "Collega a To:Tally"; "Episodi non abbinati" (gialli)
 * con il dettaglio a scomparsa e "Ricalcola". Nessun calcolo nuovo per aprire
 * la pagina: la extra-watchlist (cache breve) e le traduzioni già in cache.
 */
export default async function LinkProblemsPage({ searchParams }: Props) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.min(10_000, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const { t } = await getI18n();
  const r = await attempt(() => linkProblems(user));
  const rows = r.ok ? r.value.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];
  const hasMore = r.ok && r.value.length > page * PAGE_SIZE;

  return (
    <div className="space-y-6">
      <PageHeader title={t("mapping.title")} description={t("mapping.description")} />
      {!r.ok && <ErrorState detail={r.error} />}
      {r.ok && r.value.length === 0 && <EmptyState text={t("mapping.allLinked")} />}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface-100">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">{t("watchlist.cover")}</TableHead>
                <TableHead>{t("table.title")}</TableHead>
                <TableHead>{t("mapping.problem")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.kind}:${row.anilistId}`} data-testid="mapping-row">
                  <TableCell>
                    <span className="block w-10 overflow-hidden rounded-xs">
                      <CoverImage src={row.coverUrl} alt="" width={40} />
                    </span>
                  </TableCell>
                  <TableCell>
                    <Link href={animeHref(row.anilistId)} className="font-semibold text-ink transition-colors hover:text-brand">
                      {row.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-body-sm">
                    {row.kind === "notLinked" ? (
                      <LinkToTotally anilistId={row.anilistId} query={row.title} extraOnly manual={null} testId={`totally-link-${row.anilistId}`} />
                    ) : (
                      <details>
                        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-ink">
                          <span aria-hidden className="size-2 rounded-full bg-warning" />
                          {t("mapping.unmatchedCount", { list: row.mapping.unmatched.join(", ") })}
                        </summary>
                        <div className="mt-1 text-ink-muted">
                          <span className="block">{row.mapping.externalId}</span>
                          {ranges(row.mapping.episodes).map((x) => (
                            <span key={x.from} className="block">
                              {x.from === x.to ? t("mapping.rangeOne", { from: x.from, season: x.season, epFrom: x.epFrom }) : t("mapping.range", x)}
                            </span>
                          ))}
                        </div>
                      </details>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.kind === "unmatched" && (
                      <form action={recomputeMappingAction}>
                        <input type="hidden" name="anilistId" value={row.anilistId} />
                        <Button type="submit" variant="ghost" size="icon" aria-label={`${t("mapping.recalc")} (${row.title})`} title={t("mapping.recalc")}>
                          <RefreshCw aria-hidden />
                        </Button>
                      </form>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {/* Pagine locali: il pager vuole un cursore, qui basta il numero di pagina. */}
      {r.ok && <WatchlistPager base={{}} page={page} nextCursor={hasMore ? "next" : null} path={PATH} />}
    </div>
  );
}
