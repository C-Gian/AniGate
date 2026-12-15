import Link from "next/link";
import { pageNumbers } from "@/lib/pagination";

/**
 * Paginazione (task 006): numeri di pagina + precedente/successiva. Con il
 * totale aperto (AniList) l'ultima pagina nota è la successiva a quella attuale.
 */
export function Pagination({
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
  return (
    <nav aria-label="Pagine" className="flex flex-wrap items-center gap-1 text-sm">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="rounded px-2 py-1 hover:bg-accent" rel="prev">
          ← Precedente
        </Link>
      ) : (
        <span className="px-2 py-1 text-muted-foreground" aria-disabled="true">
          ← Precedente
        </span>
      )}
      {numbers.map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} className="px-1 text-muted-foreground">
            …
          </span>
        ) : (
          <Link
            key={n}
            href={hrefFor(n)}
            aria-label={`Pagina ${n}`}
            aria-current={n === page ? "page" : undefined}
            className={`min-w-8 rounded px-2 py-1 text-center ${n === page ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
          >
            {n}
          </Link>
        ),
      )}
      {!lastPage && hasNextPage && <span className="px-1 text-muted-foreground">…</span>}
      {page < lastKnown ? (
        <Link href={hrefFor(page + 1)} className="rounded px-2 py-1 hover:bg-accent" rel="next">
          Successiva →
        </Link>
      ) : (
        <span className="px-2 py-1 text-muted-foreground" aria-disabled="true">
          Successiva →
        </span>
      )}
    </nav>
  );
}
