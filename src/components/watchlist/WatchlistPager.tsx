import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { Button } from "@/components/ui/button";

type Base = { state?: string; q?: string };

/** URL di una pagina della Watchlist (o di "Controlla traduzione" con `path`). */
export function watchlistHref(params: Base & { page?: number; cursor?: string | null }, path = "/watchlist"): string {
  const sp = new URLSearchParams();
  if (params.state) sp.set("state", params.state);
  if (params.q) sp.set("q", params.q);
  if (params.page && params.page > 1 && params.cursor) {
    sp.set("page", String(params.page));
    sp.set("cursor", params.cursor);
  }
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Paginazione a cursore della libreria To:Tally (task 014): la pagina n+1
 * vuole `page` e il `nextCursor` ricevuto, quindi si va solo avanti; "Prima
 * pagina" riparte da capo. Stessa paginazione in Watchlist e "Controlla traduzione".
 */
export async function WatchlistPager({ base, page, nextCursor, path }: { base: Base; page: number; nextCursor: string | null; path?: string }) {
  const { t } = await getI18n();
  if (page <= 1 && !nextCursor) return null;
  return (
    <nav aria-label={t("watchlist.pages")} className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-body-sm text-ink-muted">{t("watchlist.page", { n: page })}</span>
      <div className="flex gap-2">
        {page > 1 && (
          <Button asChild variant="soft" size="sm">
            <Link href={watchlistHref(base, path)}>{t("watchlist.first")}</Link>
          </Button>
        )}
        {nextCursor && (
          <Button asChild variant="soft" size="sm">
            <Link href={watchlistHref({ ...base, page: page + 1, cursor: nextCursor }, path)} data-testid="watchlist-next">
              {t("watchlist.next")}
            </Link>
          </Button>
        )}
      </div>
    </nav>
  );
}
