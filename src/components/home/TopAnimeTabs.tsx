"use client";

import { List, Play, Radio, Trophy } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/i18n/I18nProvider";
import { ScoreBadge } from "@/components/media/ScoreBadge";
import { EmptyState, ErrorState } from "@/components/states/StateBlocks";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { animeHref } from "@/lib/links";
import type { MessageKey } from "@/i18n";
import type { MediaCardData } from "@/server/anilist/types";

type Result = { ok: true; items: MediaCardData[] } | { ok: false; error: string };
type Tab = { value: string; label: MessageKey; result: Result };

/** Numeri 1-3 con i gradienti oro, argento, bronzo; 4-10 a contorno `ink-subtle` su `bg-300`. */
const RANK_FILL = [
  "bg-linear-to-b from-rank-gold to-rank-gold-deep text-gradient",
  "bg-linear-to-b from-rank-silver to-rank-silver-deep text-gradient",
  "bg-linear-to-b from-rank-bronze to-rank-bronze-deep text-gradient",
];

function RankNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pr-1 text-center text-[34px] leading-none font-extrabold tracking-[-0.05em] italic sm:text-rank",
        RANK_FILL[n - 1] ?? "text-surface-300 [-webkit-text-stroke:1.5px_var(--ink-subtle)]",
      )}
    >
      {n}
    </span>
  );
}

/** Classifica 1-10 di una scheda: righe tinte dall'immagine sfocata del titolo. */
function Ranking({ items }: { items: MediaCardData[] }) {
  const { t, code } = useI18n();
  if (items.length === 0) return <EmptyState icon={Trophy} text={t("top.empty")} />;
  return (
    <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1" aria-label={t("top.ranking")}>
      {items.map((m, i) => (
        <li key={m.anilistId} data-testid="top-item">
          <Link
            href={animeHref(m.anilistId)}
            aria-label={`${i + 1}. ${m.title}`}
            className="group relative isolate grid grid-cols-[58px_46px_minmax(0,1fr)_40px] items-center gap-3 overflow-hidden rounded-lg border border-line bg-surface-100 py-3 pr-3 transition-colors duration-150 hover:border-line-strong"
          >
            <span aria-hidden className="absolute -inset-6 -z-20 opacity-40 blur-[10px] saturate-[1.15]">
              {/* Sfondo sfocato: basta una copertina piccola. */}
              {m.coverUrl && <Image src={m.coverUrl} alt="" fill sizes="128px" className="object-cover" />}
            </span>
            <span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-r from-scrim to-transparent" />
            <RankNumber n={i + 1} />
            <span className="relative h-[66px] w-[46px] overflow-hidden rounded-sm border border-line-strong">
              {m.coverUrl ? (
                <Image src={m.coverUrl} alt="" fill sizes="46px" className="object-cover" />
              ) : (
                <span className="block size-full bg-surface-200" />
              )}
            </span>
            <span className="min-w-0 space-y-1">
              <span className="line-clamp-2 text-[15px] leading-[19px] font-bold text-ink">{m.title}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-body-sm text-ink-muted">
                <ScoreBadge score={m.score} className="font-semibold text-ink-muted" />
                <span>{code("format", m.format)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-1">
                {m.status === "RELEASING" && (
                  <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border border-success-line bg-success-soft px-1.5 text-[11px] leading-none font-bold text-success">
                    <Radio aria-hidden className="size-3.5" />
                    <span className="sr-only">{t("media.airing")}</span>
                  </span>
                )}
                {m.episodes ? (
                  <span className="inline-flex h-[22px] items-center gap-1 rounded-sm border border-line-strong bg-line px-1.5 text-[11px] leading-none font-bold text-ink tabular-nums">
                    <List aria-hidden className="size-3" />
                    {t("media.episodesShort", { n: m.episodes })}
                  </span>
                ) : null}
              </span>
            </span>
            <span
              aria-hidden
              className="glass flex size-10 items-center justify-center rounded-full border border-line-strong transition-colors duration-150 group-hover:bg-primary group-hover:text-on-primary"
            >
              <Play className="size-4 fill-current" />
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Top anime (task 006, aspetto task 007): schede segmentate Oggi / Settimana / Sempre. */
export function TopAnimeTabs({ tabs }: { tabs: Tab[] }) {
  const { t } = useI18n();
  return (
    <Tabs defaultValue={tabs[0]?.value}>
      <TabsList aria-label={t("top.period")}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {t(tab.label)}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value}>
          {tab.result.ok ? <Ranking items={tab.result.items} /> : <ErrorState text={t("top.error")} detail={tab.result.error} />}
        </TabsContent>
      ))}
    </Tabs>
  );
}
