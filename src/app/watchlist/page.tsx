import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorState } from "@/components/states/StateBlocks";
import { WatchlistTable } from "@/components/watchlist/WatchlistTable";
import { WatchlistTabs } from "@/components/watchlist/WatchlistTabs";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { isWatchlistState, listWatchlist } from "@/server/watchlist";

type Props = { searchParams: Promise<{ state?: string }> };

export default async function WatchlistPage({ searchParams }: Props) {
  const user = await requireUser();
  const { state: raw } = await searchParams;
  const state = isWatchlistState(raw) ? raw : null;
  const r = await attempt(() => listWatchlist(user.id));
  const counts: Record<string, number> = {};
  if (r.ok) for (const e of r.value) counts[e.state] = (counts[e.state] ?? 0) + 1;
  return (
    <div className="space-y-6">
      <PageHeader title="Watchlist" description="Tutti i titoli delle tue liste, filtrabili per stato." />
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
