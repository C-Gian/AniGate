import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { WATCHLIST_LABEL_KEYS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";
import { watchlistHref } from "./WatchlistPager";

/**
 * Schede per stato (aspetto task 007: pillola segmentata, attivo bianco).
 * Task 014: le 5 liste di To:Tally; i numeri vengono dal riepilogo (`totalCount`).
 */
export async function WatchlistTabs({ current, counts, query }: { current: WatchlistState; counts: Record<string, number> | null; query: string }) {
  const { t } = await getI18n();
  return (
    <nav aria-label={t("watchlist.states")} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-surface-100 p-1 scrollbar-none">
      {WATCHLIST_STATES.map((s) => (
        <Link
          key={s}
          href={watchlistHref({ state: s, q: query })}
          aria-current={s === current ? "page" : undefined}
          data-testid={`watchlist-tab-${s}`}
          className={cn(
            "inline-flex h-9 shrink-0 items-center rounded-full px-4 text-body-sm font-semibold transition-colors duration-150",
            s === current ? "bg-primary text-on-primary" : "text-ink-muted hover:text-ink",
          )}
        >
          {t(WATCHLIST_LABEL_KEYS[s])}
          {counts && ` (${counts[s] ?? 0})`}
        </Link>
      ))}
    </nav>
  );
}
