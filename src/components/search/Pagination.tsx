import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { pageNumbers } from "@/lib/pagination";

const cell =
  "inline-flex h-10 min-w-10 items-center justify-center rounded-md border border-line bg-surface-100 px-3 text-body font-semibold text-ink-muted tabular-nums transition-colors duration-150";
const link = "hover:bg-surface-200 hover:text-ink";
const disabled = "pointer-events-none opacity-45";

/**
 * Paginazione (task 006, aspetto task 007): numeri di pagina + precedente/successiva,
 * pagina corrente bianca. Con il totale aperto (AniList) l'ultima pagina nota
 * è la successiva a quella attuale.
 */
export async function Pagination({
  page,
  hasNextPage,
  lastPage,
  hrefFor,
}: {
  page: number;
  hasNextPage: boolean;
  lastPage: number | null;
  hrefFor: (p: number) => string;
}) {
  const lastKnown = lastPage ?? (hasNextPage ? page + 1 : page);
  if (lastKnown <= 1) return null;
  const numbers = pageNumbers(page, lastKnown);
  const { t } = await getI18n();
  return (
    <nav aria-label={t("pagination.label")} className="flex flex-wrap items-center justify-center gap-1.5 pt-4">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={cn(cell, link)} rel="prev">
          {t("pagination.prev")}
        </Link>
      ) : (
        <span className={cn(cell, disabled)} aria-disabled="true">
          {t("pagination.prev")}
        </span>
      )}
      {numbers.map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} className="px-1 text-ink-subtle">
            …
          </span>
        ) : (
          <Link
            key={n}
            href={hrefFor(n)}
            aria-label={t("pagination.page", { n })}
            aria-current={n === page ? "page" : undefined}
            className={cn(cell, n === page ? "border-transparent bg-primary text-on-primary" : link)}
          >
            {n}
          </Link>
        ),
      )}
      {!lastPage && hasNextPage && <span className="px-1 text-ink-subtle">…</span>}
      {page < lastKnown ? (
        <Link href={hrefFor(page + 1)} className={cn(cell, link)} rel="next">
          {t("pagination.next")}
        </Link>
      ) : (
        <span className={cn(cell, disabled)} aria-disabled="true">
          {t("pagination.next")}
        </span>
      )}
    </nav>
  );
}
