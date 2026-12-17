"use client";

import { ArrowDown, ArrowUp, ListVideo, Search, Star } from "lucide-react";
import Link from "next/link";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { setListNotifyAction } from "@/app/_actions";
import { CoverImage } from "@/components/media/CoverImage";
import { EmptyState } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/components/i18n/I18nProvider";
import type { MessageKey } from "@/i18n";
import { animeHref } from "@/lib/links";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";

export type ProfileEntry = {
  mediaId: number;
  anilistId: number;
  title: string;
  coverUrl: string | null;
  state: WatchlistState;
  createdAt: string;
  format: string | null;
  score: number | null;
  episodes: number | null;
  year: number | null;
};

type SortKey = "added" | "title" | "score" | "year";
const SORT_LABELS: Record<SortKey, MessageKey> = { added: "plist.sortAdded", title: "table.title", score: "info.score", year: "search.year" };

/** Confronto con i valori mancanti sempre in fondo, in entrambe le direzioni. */
function compare(a: ProfileEntry, b: ProfileEntry, key: SortKey, dir: 1 | -1): number {
  const value = (e: ProfileEntry): string | number | null =>
    key === "added" ? e.createdAt : key === "title" ? e.title.toLocaleLowerCase() : key === "score" ? e.score : e.year;
  const va = value(a);
  const vb = value(b);
  if (va === null && vb === null) return 0;
  if (va === null) return 1;
  if (vb === null) return -1;
  if (typeof va === "string" && typeof vb === "string") return va.localeCompare(vb) * dir;
  return ((va as number) - (vb as number)) * dir;
}

function NotifySwitch({ state, enabled }: { state: WatchlistState; enabled: boolean }) {
  const [, start] = useTransition();
  const [value, setValue] = useOptimistic(enabled);
  const { t } = useI18n();
  return (
    <label className="flex w-fit cursor-pointer items-center gap-2.5 text-body-sm text-ink-muted">
      <Switch
        checked={value}
        aria-label={`${t("plist.notify")} (${WATCHLIST_LABELS[state]})`}
        onCheckedChange={(v) =>
          start(async () => {
            setValue(v);
            await setListNotifyAction(state, v);
          })
        }
      />
      {t("plist.notify")}
    </label>
  );
}

/**
 * Watchlist nel profilo (task 006): una scheda per lista, ricerca per titolo,
 * ordinamento (data di aggiunta, titolo, punteggio, anno) crescente o
 * decrescente, tabella e opzione notifiche della lista.
 */
export function ProfileWatchlist({ entries, notify }: { entries: ProfileEntry[]; notify: Record<WatchlistState, boolean> }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("added");
  const [dir, setDir] = useState<1 | -1>(-1);
  const { t, f, code } = useI18n();

  const byState = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const out = Object.fromEntries(WATCHLIST_STATES.map((s) => [s, [] as ProfileEntry[]])) as Record<WatchlistState, ProfileEntry[]>;
    for (const e of entries) if (!q || e.title.toLocaleLowerCase().includes(q)) out[e.state].push(e);
    for (const s of WATCHLIST_STATES) out[s].sort((a, b) => compare(a, b, sort, dir));
    return out;
  }, [entries, query, sort, dir]);

  return (
    <Tabs defaultValue="watching" className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label={t("plist.lists")} size="lg" className="max-w-full overflow-x-auto scrollbar-none">
          {WATCHLIST_STATES.map((s) => (
            <TabsTrigger key={s} value={s}>
              {WATCHLIST_LABELS[s]} ({entries.filter((e) => e.state === s).length})
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
            <input
              type="search"
              aria-label={t("plist.search")}
              placeholder={t("plist.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={cn(fieldClass, "w-56 pl-9")}
            />
          </span>
          <NativeSelect aria-label={t("plist.sortBy")} value={sort} onChange={(e) => setSort(e.target.value as SortKey)} wrapperClassName="w-48">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {t(SORT_LABELS[k])}
              </option>
            ))}
          </NativeSelect>
          <Button
            variant="soft"
            size="icon"
            onClick={() => setDir((d) => (d === 1 ? -1 : 1))}
            aria-label={dir === 1 ? t("plist.ascending") : t("plist.descending")}
          >
            {dir === 1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
          </Button>
        </div>
      </div>
      {WATCHLIST_STATES.map((s) => (
        <TabsContent key={s} value={s} className="overflow-hidden rounded-lg border border-line bg-surface-100">
          <div className="border-b border-line px-4 py-3">
            <NotifySwitch state={s} enabled={notify[s]} />
          </div>
          {byState[s].length === 0 ? (
            <EmptyState plain icon={ListVideo} text={query ? t("plist.noMatch") : t("plist.empty")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead className="w-14">{t("plist.cover")}</TableHead>
                  <TableHead>{t("table.title")}</TableHead>
                  <TableHead>{t("plist.anilistScore")}</TableHead>
                  <TableHead>{t("plist.type")}</TableHead>
                  <TableHead>{t("info.episodes")}</TableHead>
                  <TableHead>{t("search.year")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byState[s].map((e, i) => (
                  <TableRow key={e.mediaId} data-testid="watchlist-row">
                    <TableCell className="font-mono text-ink-subtle">{i + 1}</TableCell>
                    <TableCell>
                      <span className="block w-10 overflow-hidden rounded-xs">
                        <CoverImage src={e.coverUrl} alt="" width={40} />
                      </span>
                    </TableCell>
                    <TableCell>
                      <Link href={animeHref(e.anilistId)} className="font-semibold text-ink transition-colors hover:text-brand">
                        {e.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {e.score ? (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Star aria-hidden className="size-3.5 fill-rank-gold text-rank-gold" />
                          {f.score(e.score)}
                        </span>
                      ) : (
                        f.score(e.score)
                      )}
                    </TableCell>
                    <TableCell className="text-ink-muted">{code("format", e.format)}</TableCell>
                    <TableCell className="font-mono text-ink-muted">{e.episodes ?? "—"}</TableCell>
                    <TableCell className="font-mono text-ink-muted">{e.year ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
