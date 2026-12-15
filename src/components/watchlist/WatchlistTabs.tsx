import Link from "next/link";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/server/watchlist";

export function WatchlistTabs({ current, counts }: { current: WatchlistState | null; counts: Record<string, number> }) {
  const tabs: { key: WatchlistState | null; label: string }[] = [
    { key: null, label: "Tutti" },
    ...WATCHLIST_STATES.map((s) => ({ key: s, label: WATCHLIST_LABELS[s] })),
  ];
  return (
    <nav aria-label="Stati watchlist" className="flex flex-wrap gap-3 text-sm">
      {tabs.map((t) => (
        <Link
          key={t.key ?? "all"}
          href={t.key ? `/watchlist?state=${t.key}` : "/watchlist"}
          aria-current={t.key === current ? "page" : undefined}
          className={t.key === current ? "font-semibold underline" : "hover:underline"}
        >
          {t.label} ({t.key ? (counts[t.key] ?? 0) : Object.values(counts).reduce((a, b) => a + b, 0)})
        </Link>
      ))}
    </nav>
  );
}
