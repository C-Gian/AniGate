import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { getI18n } from "@/i18n/server";
import { ErrorState, InlineMessage } from "@/components/states/StateBlocks";
import { WatchlistPager, watchlistHref } from "@/components/watchlist/WatchlistPager";
import { WatchlistSearch } from "@/components/watchlist/WatchlistSearch";
import { WatchlistTable } from "@/components/watchlist/WatchlistTable";
import { WatchlistTabs } from "@/components/watchlist/WatchlistTabs";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { isWatchlistState, LibraryChangedError, stateSummary, watchlistPage, type WatchlistState } from "@/server/watchlist";
import { staleSince } from "@/server/totally/read-cache";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Watchlist (task 014): l'unica pagina che mostra i titoli della libreria
 * To:Tally, a pagine da 50 (una chiamata `GET /library` per pagina, con
 * stato e ricerca), con la extra-watchlist nella scheda giusta. Le righe usano
 * solo i dati della libreria; il collegamento AniList si risolve dopo, solo
 * per le righe visibili (`LazyAnimeLink`).
 */
export default async function WatchlistPage({ searchParams }: Props) {
  const user = await requireUser();
  const sp = await searchParams;
  const rawState = one(sp.state);
  const state: WatchlistState = isWatchlistState(rawState) ? rawState : "watching";
  const query = (one(sp.q) ?? "").trim().slice(0, 100);
  const cursor = one(sp.cursor)?.slice(0, 500) || undefined;
  const pageNumber = Math.min(10_000, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const changed = one(sp.changed) === "1";

  const summary = await attempt(() => stateSummary(user));
  const r = await attempt(() => watchlistPage(user, { state, query, page: pageNumber, cursor }));
  if (!r.ok && r.cause instanceof LibraryChangedError) redirect(`${watchlistHref({ state, q: query })}${query ? "&" : "?"}changed=1`);
  const stale = staleSince();
  const { t } = await getI18n();
  const counts: Record<string, number> = {};
  if (summary.ok) for (const s of Object.keys(summary.value.library) as WatchlistState[]) counts[s] = summary.value.library[s] + summary.value.extra[s];

  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.watchlist")} description={t("watchlist.description")} />
      {stale && <TotallyStaleNotice at={stale} />}
      {changed && <InlineMessage kind="ok" className="text-ink-muted">{t("watchlist.changed")}</InlineMessage>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <WatchlistTabs current={state} counts={summary.ok ? counts : null} query={query} />
        <WatchlistSearch state={state} query={query} />
      </div>
      {r.ok ? (
        <>
          <WatchlistTable rows={r.value.rows} />
          <WatchlistPager base={{ state, q: query }} page={r.value.page} nextCursor={r.value.nextCursor} />
        </>
      ) : (
        <ErrorState detail={r.error} />
      )}
    </div>
  );
}
