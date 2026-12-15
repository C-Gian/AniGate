/**
 * Numeri delle pagine da mostrare: la prima, l'ultima nota, e quelle intorno
 * alla corrente; `null` = salto ("…").
 */
export function pageNumbers(page: number, lastKnown: number, radius = 2): (number | null)[] {
  const pages = new Set([1, lastKnown]);
  for (let p = page - radius; p <= page + radius; p++) if (p >= 1 && p <= lastKnown) pages.add(p);
  const sorted = [...pages].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}
