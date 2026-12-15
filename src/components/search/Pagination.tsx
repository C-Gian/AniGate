import Link from "next/link";

export function Pagination({ page, hasNextPage, hrefFor }: { page: number; hasNextPage: boolean; hrefFor: (p: number) => string }) {
  if (page <= 1 && !hasNextPage) return null;
  return (
    <nav aria-label="Pagine" className="flex gap-4 text-sm">
      {page > 1 && <Link href={hrefFor(page - 1)} className="underline">← Precedente</Link>}
      <span className="text-muted-foreground">Pagina {page}</span>
      {hasNextPage && <Link href={hrefFor(page + 1)} className="underline">Successiva →</Link>}
    </nav>
  );
}
