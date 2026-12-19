"use client";

import { ArrowUpRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { setWatchlistStateAction } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Skeleton } from "@/components/ui/skeleton";
import { outcomeText } from "@/components/watchlist/AddToListMenu";
import { animeHref } from "@/lib/links";
import { cn } from "@/lib/utils";
import { WATCHLIST_ICONS, WATCHLIST_LABEL_KEYS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";
import { ScoreBadge } from "./ScoreBadge";
import type { CardHint, Preview, PreviewStore } from "./preview-store";

function ListActions({ value, store }: { value: Preview; store: PreviewStore }) {
  const { t, f } = useI18n();
  const { list, pending, media: { anilistId: id } } = value;
  const message = value.outcome && outcomeText(value.outcome, t);
  async function choose(next: WatchlistState | "none") {
    if (!list || pending || next === list.state) return;
    if (next === "none" && !window.confirm(t(list.extraOnly ? "preview.confirmExtra" : "totally.confirmRemove"))) return;
    store.put(id, { ...value, pending: true, outcome: undefined });
    try {
      const outcome = await setWatchlistStateAction(value.mediaId, next, next === "none", true);
      const state = outcome.result === "serverState" ? outcome.state
        : ["saved", "queued", "localOnly"].includes(outcome.result) ? (next === "none" ? null : next)
        : list.state;
      const updated = { ...list, state };
      store.setTitle(id, updated);
      store.put(id, { ...value, list: updated, outcome });
    } catch {
      store.put(id, { ...value, outcome: { result: "error", message: t("state.error") } });
    }
  }
  if (!list) return null;
  const StateIcon = WATCHLIST_ICONS[list.state ?? "none"];
  return (
    <div className="space-y-2 border-t border-line pt-3" aria-busy={pending}>
      <div className="flex items-center justify-between gap-1">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-glass px-2.5 py-1 text-caption font-semibold text-white" aria-live="polite">
          <StateIcon aria-hidden className="size-3.5" />
          {list.state ? t(WATCHLIST_LABEL_KEYS[list.state]) : t("preview.none")}
        </p>
        {list.state && (
          <button type="button" className="inline-flex min-h-8 items-center gap-1 text-caption text-ink-muted hover:text-danger pointer-coarse:min-h-10"
            onClick={() => choose("none")} disabled={pending}>
            <Trash2 aria-hidden className="size-3.5" />{t("list.remove")}
          </button>
        )}
      </div>
      <div role="group" aria-label={t("list.label")} className="flex flex-wrap gap-1.5">
        {WATCHLIST_STATES.map((state) => {
          const Icon = WATCHLIST_ICONS[state];
          const active = state === list.state;
          const off = state === "onhold" && list.extraOnly;
          return (
            <button key={state} type="button" aria-pressed={active} disabled={off} aria-disabled={pending || off}
              title={off ? t("list.onHoldUnavailable") : undefined}
              onClick={() => choose(state)}
              className={cn(
                "inline-flex min-h-8 items-center justify-center gap-1 rounded-full border bg-glass px-2.5 text-caption font-semibold text-white transition-colors duration-150 hover:bg-black/80 disabled:opacity-40 pointer-coarse:min-h-10",
                active ? "border-white/60" : "border-line-strong",
              )}>
              <Icon aria-hidden className="size-3.5" />
              {t(WATCHLIST_LABEL_KEYS[state])}
            </button>
          );
        })}
      </div>
      {value.stale && <p className="text-caption text-warning">{t("totally.stale", { time: f.time(new Date(value.stale)) })}</p>}
      {message && <p className={cn("text-caption", message.error ? "text-danger" : "text-ink-muted")} role={message.error ? "alert" : "status"}>{message.text}</p>}
    </div>
  );
}

export function PreviewPanel({ hint, value, store }: {
  hint: CardHint; value: Preview | null | undefined; store: PreviewStore;
}) {
  const { t, tn, f, code } = useI18n();
  const m = value?.media ?? hint;
  const seasons = value?.seasons;
  const next = m.nextEpisode;
  const meta = [m.status && code("status", m.status), m.format && code("format", m.format), m.seasonYear].filter(Boolean);
  const summary = [
    seasons && t("seasons.season", { n: seasons.number }),
    seasons && seasons.count > 1 && t("preview.seasons", { count: seasons.count }),
    m.episodes != null && tn("hero.episodes", m.episodes),
    !m.episodes && !next && m.status && code("status", m.status),
    next && t("preview.next", { n: next.episode, date: f.dayMonth(new Date(next.airingAt)) }),
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <div>
        <Dialog.Title className="line-clamp-2 pr-7 text-title-sm font-bold wrap-anywhere">{m.title}</Dialog.Title>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          <ScoreBadge score={m.score ?? null} />{meta.join(" · ")}
        </div>
      </div>
      {value === undefined ? <Skeleton className="h-16" /> : value?.description && (
        <p className="line-clamp-4 text-body-sm text-ink-muted">{value.description}</p>
      )}
      {!!m.genres?.length && <div className="flex flex-wrap gap-1">
        {m.genres.slice(0, 4).map((genre) => <span key={genre} className="rounded-full bg-surface-300 px-2 py-1 text-mini font-semibold">{genre}</span>)}
      </div>}
      {value === undefined ? (
        <div role="status" aria-label={t("loading.generic")} className="space-y-2">
          <Skeleton className="h-4 w-2/3" /><Skeleton className="h-9" /><Skeleton className="h-8 w-3/4" />
        </div>
      ) : (
        <>
          {!!summary.length && <p className="text-caption font-medium">{summary.join(" · ")}</p>}
          {value?.list ? <ListActions value={value} store={store} /> : (
            <div className="text-body-sm text-ink-muted" role="alert">
              {t("state.error")} <button type="button" className="min-h-10 text-brand" onClick={() => store.load(hint.anilistId, true)}>{t("common.retry")}</button>
            </div>
          )}
        </>
      )}
      <Link href={animeHref(hint.anilistId)} prefetch={false} className="flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-primary text-body-sm font-bold text-on-primary hover:opacity-90">
        {t("preview.details")} <ArrowUpRight aria-hidden className="size-4" />
      </Link>
    </div>
  );
}
