"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CoverImage } from "@/components/media/CoverImage";
import { EmptyState } from "@/components/states/StateBlocks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { airingStatus } from "@/lib/labels";
import { animeHref } from "@/lib/links";

export type ScheduleItem = { anilistId: number; title: string; coverUrl: string | null; episode: number; airingAt: string; time: string };
export type ScheduleDay = { key: string; label: string; sublabel: string; items: ScheduleItem[] };

/** Schedule della home (task 006): una scheda per ciascuno dei 7 giorni da oggi; il conto alla rovescia si aggiorna ogni 30 s. */
export function ScheduleTabs({ days, nowIso }: { days: ScheduleDay[]; nowIso: string }) {
  const [now, setNow] = useState(() => Date.parse(nowIso));
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Tabs defaultValue={days[0]?.key}>
      <TabsList aria-label="Giorni" className="w-full justify-between">
        {days.map((d) => (
          <TabsTrigger key={d.key} value={d.key} className="flex-1 flex-col py-1 h-auto">
            <span>{d.label}</span>
            <span className="text-xs text-muted-foreground">{d.sublabel}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {days.map((d) => (
        <TabsContent key={d.key} value={d.key}>
          {d.items.length === 0 ? (
            <EmptyState text="Nessuna uscita in questo giorno." />
          ) : (
            <ul className="divide-y text-sm">
              {d.items.map((it) => (
                <li key={`${it.anilistId}-${it.episode}`} data-testid="schedule-item" className="flex items-center gap-3 py-2">
                  <time dateTime={it.airingAt} className="w-12 shrink-0 tabular-nums text-muted-foreground">
                    {it.time}
                  </time>
                  <span className="w-9 shrink-0">
                    <CoverImage src={it.coverUrl} alt="" width={36} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link href={animeHref(it.anilistId)} className="line-clamp-1 font-medium hover:underline">
                      {it.title}
                    </Link>
                    <span className="text-xs text-muted-foreground">Episodio {it.episode}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground" data-testid="schedule-status" suppressHydrationWarning>
                    {airingStatus(it.airingAt, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
