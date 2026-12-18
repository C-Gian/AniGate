import { PageHeader } from "@/components/layout/PageHeader";
import { getI18n } from "@/i18n/server";
import { ErrorState } from "@/components/states/StateBlocks";
import { WatchlistTable } from "@/components/watchlist/WatchlistTable";
import { WatchlistTabs } from "@/components/watchlist/WatchlistTabs";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { isWatchlistState, listWatchlist } from "@/server/watchlist";
import { staleSince } from "@/server/totally/read-cache";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";

type Props = { searchParams: Promise<{ state?: string }> };

export default async function WatchlistPage({ searchParams }: Props) {
  const user = await requireUser();
  const { state: raw } = await searchParams;
  const state = isWatchlistState(raw) ? raw : null;
  const r = await attempt(() => listWatchlist(user));
  const stale = staleSince();
  const { t } = await getI18n();
  const counts: Record<string, number> = {};
  if (r.ok) for (const e of r.value) counts[e.state] = (counts[e.state] ?? 0) + 1;
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.watchlist")} description={t("watchlist.description")} />
      {stale && <TotallyStaleNotice at={stale} />}
      {r.ok ? (
        <>
          <WatchlistTabs current={state} counts={counts} />
          <WatchlistTable items={state ? r.value.filter((e) => e.state === state) : r.value} />
        </>
      ) : (
        <ErrorState detail={r.error} />
      )}
    </div>
  );
}
