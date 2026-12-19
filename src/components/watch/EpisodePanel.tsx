"use client";

import { Check, Circle, LayoutGrid, List, Search, SquareCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { setEpisodeWatchedAction } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
import { PreviewStoreContext } from "@/components/media/preview-store";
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
 * Task 014: su ogni episodio il controllo "Visto / Non visto" (nella lista un
 * pulsante per riga; nella griglia la modalità "Segna visti", in cui toccare un
 * numero cambia la spunta invece di aprirlo), per correggere aperture o
 * segnature sbagliate. Segue To:Tally (o solo AniGate per i titoli senza TMDB).
 */
export function EpisodePanel({ anilistId, mediaId, episodes, current }: { anilistId: number; mediaId: number; episodes: PanelEpisode[]; current: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const previewStore = useContext(PreviewStoreContext);
  const [overrides, setOverrides] = useState<Map<number, boolean>>(() => new Map());
  const [, startToggle] = useTransition();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const isWatched = (e: PanelEpisode) => overrides.get(e.number) ?? e.watched;
  const toggle = (e: PanelEpisode) => {
    const next = !isWatched(e);
    setOverrides((m) => new Map(m).set(e.number, next));
    setNotice(null);
    startToggle(async () => {
      const r = await setEpisodeWatchedAction(mediaId, e.number, next);
      if (r.title) previewStore?.setTitle(anilistId, r.title);
      if (r.result === "error") {
        setOverrides((m) => new Map(m).set(e.number, !next));
        setNotice({ text: t("list.error", { error: r.message }), error: true });
      } else if (r.result === "queued") setNotice({ text: t("list.queued"), error: false });
    });
  };
  const many = episodes.length > EPISODE_GRID_THRESHOLD;
  const [view, setView] = useState<"list" | "grid">(many ? "grid" : "list");
  const blocks = useMemo(() => [...new Set(episodes.map((e) => blockOf(e.number)))].sort((a, b) => a - b), [episodes]);
  const [block, setBlock] = useState(() => blockOf(current));
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => {
    const q = query.trim();
    if (q) return episodes.filter((e) => String(e.number).startsWith(q));
    return many ? episodes.filter((e) => blockOf(e.number) === block) : episodes;
  }, [episodes, query, many, block]);

  useLayoutEffect(() => {
    const container = scroller.current;
    const active = container?.querySelector<HTMLElement>("[data-current-episode]");
    if (!container || !active) return;

    const center = () => {
      const bounds = active.getBoundingClientRect();
      const viewport = container.getBoundingClientRect();
      container.scrollTop += bounds.top + bounds.height / 2 - viewport.top - container.clientHeight / 2;
    };
    center();
    // Il player arriva in streaming e può cambiare l'altezza del pannello.
    const observer = new ResizeObserver(center);
    observer.observe(container);
    return () => observer.disconnect();
  }, [block, current, shown, view]);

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
      className="flex h-full max-h-[36rem] flex-col overflow-hidden rounded-lg border border-line bg-surface-100 columns:max-h-none"
      data-testid="episode-panel"
      data-view={view}
    >
      <div className="space-y-3 border-b border-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-title-sm">
            {t("episodes.title")} <span className="text-ink-subtle">({episodes.length})</span>
          </h2>
          <div className="flex items-center gap-1.5">
            {view === "grid" && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("episodes.editWatched")}
                title={t("episodes.editWatchedHint")}
                aria-pressed={editing}
                onClick={() => setEditing((v) => !v)}
                data-testid="episodes-edit-watched"
                className={cn("rounded-full max-sm:size-10", editing && "bg-primary text-on-primary hover:bg-primary hover:text-on-primary")}
              >
                <SquareCheck aria-hidden />
              </Button>
            )}
            <div className="flex gap-0.5 rounded-full border border-line bg-surface-0 p-0.5" role="group" aria-label={t("episodes.view")}>
              {viewButton("list", t("episodes.viewList"), List)}
              {viewButton("grid", t("episodes.viewGrid"), LayoutGrid)}
            </div>
          </div>
        </div>
        {notice && (
          <p role={notice.error ? "alert" : "status"} className={cn("text-caption", notice.error ? "text-danger" : "text-ink-muted")}>
            {notice.text}
          </p>
        )}
        {view === "grid" && editing && <p className="text-caption text-ink-muted">{t("episodes.editWatchedHint")}</p>}
        <form onSubmit={jump} className="flex gap-2">
          <span className="relative min-w-0 flex-1">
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
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-2">
        {shown.length === 0 ? (
          <p className="px-2 py-6 text-center text-body-sm text-ink-muted">{t("episodes.empty")}</p>
        ) : view === "grid" ? (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 p-1 columns:grid-cols-[repeat(auto-fill,minmax(max(2.75rem,calc((100%_-_1.875rem)/6)),1fr))]" aria-label={t("episodes.title")}>
            {shown.map((e) => {
              const watched = isWatched(e);
              const cell = cn(
                "flex h-10 w-full items-center sm:h-9.5 justify-center rounded-sm border text-caption font-semibold tabular-nums transition-colors duration-150",
                e.number === current
                  ? "border-brand bg-brand text-on-brand"
                  : watched
                    ? "border-line bg-surface-0 text-ink-subtle"
                    : "border-line bg-surface-200 text-ink hover:bg-surface-300",
                editing && watched && "ring-1 ring-success ring-inset",
              );
              return (
                <li key={e.number} data-current-episode={e.number === current ? "" : undefined}>
                  {editing ? (
                    <button
                      type="button"
                      onClick={() => toggle(e)}
                      aria-pressed={watched}
                      aria-label={watched ? t("episodes.markUnwatched", { n: e.number }) : t("episodes.markWatched", { n: e.number })}
                      data-testid="episode-watched-toggle"
                      className={cell}
                    >
                      {e.number}
                    </button>
                  ) : (
                    <Link
                      href={watchHref(anilistId, e.number)}
                      data-testid="episode-link"
                      data-watched={watched ? "true" : undefined}
                      aria-current={e.number === current ? "page" : undefined}
                      title={e.title ?? t("common.episodeN", { n: e.number })}
                      className={cell}
                    >
                      {e.number}
                      {watched && <span className="sr-only"> ({t("episodes.watchedLower")})</span>}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="flex flex-col gap-0.5" aria-label={t("episodes.title")}>
            {shown.map((e) => {
              const isCurrent = e.number === current;
              const watched = isWatched(e);
              return (
                <li key={e.number} data-current-episode={isCurrent ? "" : undefined} className="flex items-center gap-1">
                  <Link
                    href={watchHref(anilistId, e.number)}
                    data-testid="episode-link"
                    data-watched={watched ? "true" : undefined}
                    aria-current={isCurrent ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 min-w-0 flex-1 items-center gap-3 rounded-md px-2.5 py-2 text-body-sm transition-colors duration-150",
                      isCurrent ? "bg-brand-soft ring-1 ring-brand ring-inset" : "hover:bg-surface-200",
                    )}
                  >
                    <span className={cn("w-10 shrink-0 text-caption font-semibold tabular-nums", isCurrent ? "text-brand" : "text-ink-subtle")}>
                      {e.number}
                    </span>
                    <span className={cn("line-clamp-1 flex-1 font-semibold", watched && !isCurrent ? "text-ink-subtle" : "text-ink")}>
                      {e.title ?? t("common.episodeN", { n: e.number })}
                    </span>
                    {isCurrent && (
                      <span aria-hidden className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-micro leading-none font-bold tracking-[.06em] text-on-brand uppercase">
                        {t("episodes.now")}
                      </span>
                    )}
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => toggle(e)}
                    aria-pressed={watched}
                    aria-label={watched ? t("episodes.markUnwatched", { n: e.number }) : t("episodes.markWatched", { n: e.number })}
                    title={watched ? t("episodes.watched") : t("episodes.markWatched", { n: e.number })}
                    data-testid="episode-watched-toggle"
                    className="shrink-0 rounded-full max-sm:size-10"
                  >
                    {watched ? <Check aria-hidden className="text-success" /> : <Circle aria-hidden className="text-ink-subtle" />}
                  </Button>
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
