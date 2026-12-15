"use client";

import Link from "next/link";
import { CoverImage } from "@/components/media/CoverImage";
import { ScoreBadge } from "@/components/media/ScoreBadge";
import { EmptyState, ErrorState } from "@/components/states/StateBlocks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FORMAT_LABELS, label } from "@/lib/labels";
import { animeHref } from "@/lib/links";
import type { MediaCardData } from "@/server/anilist/types";

type Result = { ok: true; items: MediaCardData[] } | { ok: false; error: string };
type Tab = { value: string; label: string; result: Result };

/** Classifica 1-10 di una scheda. */
function Ranking({ items }: { items: MediaCardData[] }) {
  if (items.length === 0) return <EmptyState text="Nessun dato per questo periodo." />;
  return (
    <ol className="space-y-2" aria-label="Classifica">
      {items.map((m, i) => (
        <li key={m.anilistId} data-testid="top-item">
          <Link href={animeHref(m.anilistId)} className="flex items-center gap-3 rounded-md p-1 text-sm hover:bg-accent">
            <span className="w-6 text-right text-lg font-semibold tabular-nums">{i + 1}</span>
            <span className="w-10 shrink-0">
              <CoverImage src={m.coverUrl} alt="" width={40} />
            </span>
            <span className="min-w-0">
              <span className="line-clamp-2 font-medium">{m.title}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <ScoreBadge score={m.score} />
                <span>{label(FORMAT_LABELS, m.format)}</span>
                {m.episodes ? <span>{m.episodes} ep.</span> : null}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Top anime (task 006): schede Oggi / Settimana / Sempre. */
export function TopAnimeTabs({ tabs }: { tabs: Tab[] }) {
  return (
    <Tabs defaultValue={tabs[0]?.value}>
      <TabsList aria-label="Periodo">
        {tabs.map((t) => (
          <TabsTrigger key={t.value} value={t.value}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>
          {t.result.ok ? <Ranking items={t.result.items} /> : <ErrorState detail={t.result.error} />}
        </TabsContent>
      ))}
    </Tabs>
  );
}
