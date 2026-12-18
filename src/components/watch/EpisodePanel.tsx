"use client";

import { Check, LayoutGrid, List, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { watchHref } from "@/lib/links";

export type PanelEpisode = { number: number; title: string | null; watched: boolean };

/** Oltre questa soglia: griglia compatta a blocchi di 100 (task 006). */
export const EPISODE_GRID_THRESHOLD = 100;
const BLOCK = 100;

const blockOf = (n: number) => Math.floor((n - 1) / BLOCK);
const blockLabel = (b: number) => `${b * BLOCK + 1}-${(b + 1) * BLOCK}`;

/**
 * Lista episodi a destra del player (task 006; aspetto task 007: pannello alto quanto il player, legenda). Sotto la soglia: lista con
 * numero e titolo; sopra: griglia di numeri a blocchi (1-100, 101-200…) con
 * selettore. Ricerca per numero e toggle lista/griglia sempre presenti.
 * Corrente evidenziato, visti segnati. Titolo da AniList, altrimenti "Episodio N".
 * Niente miniature: stanno su host esterni non ammessi (SPEC §9, task 008).
 */
export function EpisodePanel({ anilistId, episodes, current }: { anilistId: number; episodes: PanelEpisode[]; current: number }) {
  const router = useRouter();
  const { t } = useI18n();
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

  const viewButton = (v: "list" | "grid", labelText: string, Icon: typeof List) => (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={labelText}
      aria-pressed={view === v}
      onClick={() => setView(v)}
      className={cn("rounded-full max-sm:size-10", view === v && "bg-primary text-on-primary hover:bg-primary hover:text-on-primary")}
    >
      <Icon aria-hidden />
    </Button>
  );

  return (
    <div
      className="flex h-full max-h-[36rem] flex-col overflow-hidden rounded-lg border border-line bg-surface-100 2xl:max-h-none"
      data-testid="episode-panel"
      data-view={view}
    >
      <div className="space-y-3 border-b border-line p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-title-sm">
            {t("episodes.title")} <span className="text-ink-subtle">({episodes.length})</span>
          </h2>
          <div className="flex gap-0.5 rounded-full border border-line bg-surface-0 p-0.5" role="group" aria-label={t("episodes.view")}>
            {viewButton("list", t("episodes.viewList"), List)}
            {viewButton("grid", t("episodes.viewGrid"), LayoutGrid)}
          </div>
        </div>
        <form onSubmit={jump} className="flex gap-2">
          <span className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
            <input
              type="search"
              inputMode="numeric"
              aria-label={t("episodes.searchLabel")}
              placeholder={t("episodes.searchPlaceholder")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value.replace(/\D/g, ""));
                setMissing(false);
              }}
              className={cn(fieldClass, "h-10 pl-9 text-body-sm sm:h-9")}
            />
          </span>
          <Button type="submit" size="sm" variant="soft" className="h-10 sm:h-9">
            {t("episodes.go")}
          </Button>
        </form>
        {missing && (
          <p role="alert" className="text-caption text-danger">
            {t("episodes.notFound")}
          </p>
        )}
        {many && !query && (
          <label className="flex items-center gap-2 text-caption font-semibold text-ink-muted">
            {t("episodes.block")}
            <NativeSelect
              aria-label={t("episodes.blockLabel")}
              value={block}
              onChange={(e) => setBlock(Number(e.target.value))}
              wrapperClassName="flex-1"
              className="h-10 text-body-sm sm:h-9"
            >
              {blocks.map((b) => (
                <option key={b} value={b}>
                  {blockLabel(b)}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {shown.length === 0 ? (
          <p className="px-2 py-6 text-center text-body-sm text-ink-muted">{t("episodes.empty")}</p>
        ) : view === "grid" ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 p-1 2xl:grid-cols-6" aria-label={t("episodes.title")}>
            {shown.map((e) => (
              <li key={e.number}>
                <Link
                  href={watchHref(anilistId, e.number)}
                  data-testid="episode-link"
                  data-watched={e.watched ? "true" : undefined}
                  aria-current={e.number === current ? "page" : undefined}
                  title={e.title ?? t("common.episodeN", { n: e.number })}
                  className={cn(
                    "flex h-10 items-center sm:h-9.5 justify-center rounded-sm border text-caption font-semibold tabular-nums transition-colors duration-150",
                    e.number === current
                      ? "border-brand bg-brand text-on-brand"
                      : e.watched
                        ? "border-line bg-surface-0 text-ink-subtle"
                        : "border-line bg-surface-200 text-ink hover:bg-surface-300",
                  )}
                >
                  {e.number}
                  {e.watched && <span className="sr-only"> ({t("episodes.watchedLower")})</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="flex flex-col gap-0.5" aria-label={t("episodes.title")}>
            {shown.map((e) => {
              const isCurrent = e.number === current;
              return (
                <li key={e.number}>
                  <Link
                    href={watchHref(anilistId, e.number)}
                    data-testid="episode-link"
                    data-watched={e.watched ? "true" : undefined}
                    aria-current={isCurrent ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 items-center gap-3 rounded-md px-2.5 py-2 text-body-sm transition-colors duration-150",
                      isCurrent ? "bg-brand-soft ring-1 ring-brand ring-inset" : "hover:bg-surface-200",
                    )}
                  >
                    <span className={cn("w-10 shrink-0 text-caption font-semibold tabular-nums", isCurrent ? "text-brand" : "text-ink-subtle")}>
                      {e.number}
                    </span>
                    <span className={cn("line-clamp-1 flex-1 font-semibold", e.watched && !isCurrent ? "text-ink-subtle" : "text-ink")}>
                      {e.title ?? t("common.episodeN", { n: e.number })}
                    </span>
                    {isCurrent && (
                      <span aria-hidden className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-micro leading-none font-bold tracking-[.06em] text-on-brand uppercase">
                        {t("episodes.now")}
                      </span>
                    )}
                    {e.watched && <Check aria-label={t("episodes.watched")} className="size-4 shrink-0 text-success" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-caption text-ink-subtle" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-brand" /> {t("episodes.playing")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Check className="size-3 text-success" /> {t("episodes.watched")}
        </span>
      </p>
    </div>
  );
}
