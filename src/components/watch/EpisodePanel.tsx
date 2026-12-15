"use client";

import { Check, LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { watchHref } from "@/lib/links";

export type PanelEpisode = { number: number; title: string | null; watched: boolean };

/** Oltre questa soglia: griglia compatta a blocchi di 100 (task 006). */
export const EPISODE_GRID_THRESHOLD = 100;
const BLOCK = 100;

const blockOf = (n: number) => Math.floor((n - 1) / BLOCK);
const blockLabel = (b: number) => `${b * BLOCK + 1}-${(b + 1) * BLOCK}`;

/**
 * Lista episodi a destra del player (task 006). Sotto la soglia: lista con
 * numero e titolo; sopra: griglia di numeri a blocchi (1-100, 101-200…) con
 * selettore. Ricerca per numero e toggle lista/griglia sempre presenti.
 * Corrente evidenziato, visti segnati. Niente miniature (vedi Esito del task).
 */
export function EpisodePanel({ anilistId, episodes, current }: { anilistId: number; episodes: PanelEpisode[]; current: number }) {
  const router = useRouter();
  const many = episodes.length > EPISODE_GRID_THRESHOLD;
  const [view, setView] = useState<"list" | "grid">(many ? "grid" : "list");
  const blocks = useMemo(() => [...new Set(episodes.map((e) => blockOf(e.number)))].sort((a, b) => a - b), [episodes]);
  const [block, setBlock] = useState(() => blockOf(current));
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim();
    if (q) return episodes.filter((e) => String(e.number).startsWith(q));
    return many ? episodes.filter((e) => blockOf(e.number) === block) : episodes;
  }, [episodes, query, many, block]);

  const jump = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(query.trim());
    const found = Number.isInteger(n) && episodes.some((ep) => ep.number === n);
    setMissing(!found);
    if (found) router.push(watchHref(anilistId, n));
  };

  return (
    <div className="space-y-2" data-testid="episode-panel" data-view={view}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Episodi ({episodes.length})</h2>
        <div className="flex gap-1" role="group" aria-label="Vista episodi">
          <Button
            variant={view === "list" ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="Vista lista"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            <List aria-hidden />
          </Button>
          <Button
            variant={view === "grid" ? "secondary" : "ghost"}
            size="icon-sm"
            aria-label="Vista griglia"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
          >
            <LayoutGrid aria-hidden />
          </Button>
        </div>
      </div>
      <form onSubmit={jump} className="flex gap-2">
        <input
          type="search"
          inputMode="numeric"
          aria-label="Cerca episodio per numero"
          placeholder="N. episodio"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value.replace(/\D/g, ""));
            setMissing(false);
          }}
          className="h-8 w-full rounded-md border bg-transparent px-2 text-sm"
        />
        <Button type="submit" size="sm" variant="secondary">
          Vai
        </Button>
      </form>
      {missing && <p className="text-xs text-destructive">Episodio non trovato.</p>}
      {many && !query && (
        <label className="flex items-center gap-2 text-sm">
          Blocco
          <select
            aria-label="Blocco episodi"
            value={block}
            onChange={(e) => setBlock(Number(e.target.value))}
            className="h-8 flex-1 rounded-md border bg-transparent px-2"
          >
            {blocks.map((b) => (
              <option key={b} value={b}>
                {blockLabel(b)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="max-h-[32rem] overflow-y-auto">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun episodio.</p>
        ) : view === "grid" ? (
          <ul className="grid grid-cols-5 gap-1" aria-label="Episodi">
            {shown.map((e) => (
              <li key={e.number}>
                <Link
                  href={watchHref(anilistId, e.number)}
                  data-testid="episode-link"
                  data-watched={e.watched ? "true" : undefined}
                  aria-current={e.number === current ? "page" : undefined}
                  title={e.title ?? `Episodio ${e.number}`}
                  className={`block rounded border py-1 text-center text-xs tabular-nums ${
                    e.number === current
                      ? "bg-primary text-primary-foreground"
                      : e.watched
                        ? "bg-muted text-muted-foreground line-through"
                        : "hover:bg-accent"
                  }`}
                >
                  {e.number}
                  {e.watched && <span className="sr-only"> (visto)</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y text-sm" aria-label="Episodi">
            {shown.map((e) => (
              <li key={e.number}>
                <Link
                  href={watchHref(anilistId, e.number)}
                  data-testid="episode-link"
                  data-watched={e.watched ? "true" : undefined}
                  aria-current={e.number === current ? "page" : undefined}
                  className={`flex items-center gap-2 px-2 py-1.5 ${e.number === current ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
                >
                  <span className="w-10 shrink-0 tabular-nums">{e.number}</span>
                  <span className={`line-clamp-1 flex-1 ${e.watched && e.number !== current ? "text-muted-foreground" : ""}`}>
                    {e.title ?? `Episodio ${e.number}`}
                  </span>
                  {e.watched && <Check aria-label="Visto" className="size-4 shrink-0" />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
