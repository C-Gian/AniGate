import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/server/watchlist";

/** Filtro per stato (aspetto task 007: pillola segmentata, attivo bianco). */
export async function WatchlistTabs({ current, counts }: { current: WatchlistState | null; counts: Record<string, number> }) {
  const { t } = await getI18n();
  const tabs: { key: WatchlistState | null; label: string }[] = [
    { key: null, label: t("search.any") },
    ...WATCHLIST_STATES.map((s) => ({ key: s, label: WATCHLIST_LABELS[s] })),
  ];
  return (
    <nav aria-label={t("watchlist.states")} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface-100 p-1 scrollbar-none">
      {tabs.map((tab) => (
        <Link
          key={tab.key ?? "all"}
          href={tab.key ? `/watchlist?state=${tab.key}` : "/watchlist"}
          aria-current={tab.key === current ? "page" : undefined}
          className={cn(
            "inline-flex h-9 shrink-0 items-center rounded-full px-4 text-body-sm font-semibold transition-colors duration-150",
            tab.key === current ? "bg-primary text-on-primary" : "text-ink-muted hover:text-ink",
          )}
        >
          {tab.label} ({tab.key ? (counts[tab.key] ?? 0) : Object.values(counts).reduce((a, b) => a + b, 0)})
        </Link>
      ))}
    </nav>
  );
}
