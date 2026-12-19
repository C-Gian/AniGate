"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import Image from "next/image";
import { PreviewCard } from "@/components/media/PreviewCard";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { loadMoreScheduleAction } from "@/app/_actions";
import { AppLoader } from "@/components/brand/AppLoader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n/I18nProvider";
import { EmptyState } from "@/components/states/StateBlocks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { animeHref } from "@/lib/links";
import type { ScheduleItem } from "@/server/schedule";

/** `items`: le prime uscite del giorno (le più popolari); `total`: quante sono in tutto. */
export type ScheduleDay = { key: string; label: string; sublabel: string; items: ScheduleItem[]; total: number };

/**
 * Schedule della home (task 006, aspetto task 007): striscia dei 7 giorni da
 * oggi e righe del giorno (ora, copertina, titolo, episodio, "Uscito" o conto
 * alla rovescia in accento). La prossima uscita ha la riga evidenziata. Il
 * conto alla rovescia si aggiorna ogni 30 s.
 * Task 009: in ogni giorno le uscite più popolari prima, a blocchi di 10;
 * "Load more" chiede al server il blocco successivo. L'ora resta su ogni riga.
 */
export function ScheduleTabs({ days, nowIso }: { days: ScheduleDay[]; nowIso: string }) {
  const [now, setNow] = useState(() => Date.parse(nowIso));
  const { t, f } = useI18n();
  // Uscite aggiunte con "Load more", per giorno.
  const [more, setMore] = useState<Record<string, ScheduleItem[]>>({});
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [, start] = useTransition();
  const loadMore = (day: ScheduleDay, offset: number) => {
    setLoading(day.key);
    setFailed(null);
    start(async () => {
      try {
        const r = await loadMoreScheduleAction(day.key, offset);
        setMore((m) => ({ ...m, [day.key]: [...(m[day.key] ?? []), ...r.items] }));
        setTotals((s) => ({ ...s, [day.key]: r.total }));
      } catch {
        setFailed(day.key);
      } finally {
        setLoading(null);
      }
    });
  };
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);
  const nextAt = days
    .flatMap((d) => [...d.items, ...(more[d.key] ?? [])])
    .map((it) => Date.parse(it.airingAt))
    .filter((t) => t > now)
    .sort((a, b) => a - b)[0];
  return (
    <Tabs defaultValue={days[0]?.key}>
      <TabsList
        aria-label={t("schedule.days")}
        className="grid w-full max-w-none grid-cols-7 gap-1 rounded-lg border-line bg-surface-100 p-1"
      >
        {days.map((d) => (
          <TabsTrigger
            key={d.key}
            value={d.key}
            className="group/day h-13 flex-col gap-0.5 rounded-md px-1 text-body leading-4.5 font-bold data-[state=active]:bg-surface-300 data-[state=active]:text-ink"
          >
            <span className="capitalize">{d.label}</span>
            <span className="text-mini leading-3.5 font-medium text-ink-subtle group-data-[state=active]/day:text-brand">{d.sublabel}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {days.map((d) => {
        const items = [...d.items, ...(more[d.key] ?? [])];
        const total = totals[d.key] ?? d.total;
        return (
          <TabsContent key={d.key} value={d.key}>
            {items.length === 0 ? (
              <EmptyState icon={CalendarDays} text={t("schedule.empty")} />
            ) : (
              <>
                <ul data-testid="schedule-list">
                  {items.map((it) => {
                    const status = f.airing(it.airingAt, now);
                    const upcoming = Date.parse(it.airingAt) > now;
                    return (
                      <li
                        key={`${it.anilistId}-${it.episode}`}
                        data-testid="schedule-item"
                        className={cn(
                          "grid grid-cols-[52px_42px_minmax(0,1fr)] items-center gap-x-4 gap-y-1 rounded-sm border-b border-line px-2 py-3 transition-colors duration-150 hover:bg-surface-100 sm:grid-cols-[64px_42px_minmax(0,1fr)_auto]",
                          Date.parse(it.airingAt) === nextAt && "bg-brand-soft hover:bg-brand-soft",
                        )}
                      >
                        <time dateTime={it.airingAt} className="text-body-sm font-semibold text-ink-muted tabular-nums">
                          {it.time}
                        </time>
                        <span className="relative h-14.5 w-10.5 overflow-hidden rounded-sm bg-surface-200">
                          {it.coverUrl && <Image src={it.coverUrl} alt="" fill sizes="42px" className="object-cover" />}
                        </span>
                        <PreviewCard media={it} compact className="pr-10">
                          <Link href={animeHref(it.anilistId)} className="block truncate text-title-sm text-ink hover:underline">
                            {it.title}
                          </Link>
                          <span className="mt-0.5 block text-caption text-ink-subtle">{t("common.episodeN", { n: it.episode })}</span>
                        </PreviewCard>
                        <span
                          className={cn(
                            "col-start-3 text-body-sm whitespace-nowrap sm:col-start-auto sm:text-right",
                            upcoming ? "font-bold text-brand" : "text-ink-subtle",
                          )}
                          data-testid="schedule-status"
                          suppressHydrationWarning
                        >
                          {status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {items.length < total && (
                  <div className="mt-3 flex flex-col items-center gap-2">
                    {failed === d.key && <p className="text-body-sm text-danger" role="alert">{t("schedule.moreFailed")}</p>}
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => loadMore(d, items.length)}
                      disabled={loading === d.key}
                      aria-busy={loading === d.key}
                      data-testid="schedule-more"
                    >
                      {loading === d.key ? <AppLoader size={18} /> : <ChevronDown aria-hidden />}
                      {t("schedule.more", { n: total - items.length })}
                    </Button>
                  </div>
                )}
              </>
            )}
          </TabsContent>
        );
      })}
    </Tabs>
  );
}
