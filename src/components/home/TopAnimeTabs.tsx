"use client";

import { Play, Radio, Trophy } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { airedEpisodeCount } from "@/lib/airing";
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
        "pr-1 text-center text-stat leading-none font-extrabold tracking-[-0.05em] italic",
        RANK_FILL[n - 1] ?? "text-surface-300 [-webkit-text-stroke:1.5px_var(--ink-subtle)]",
      )}
    >
      {n}
    </span>
  );
}

/**
 * Classifica 1-10 di una scheda: righe tinte dall'immagine del titolo. Task
 * 009: righe alte circa 2/3 di prima (poster più piccolo, meno padding, titolo
 * su una riga con i puntini), sfondo poco sfocato sotto un velo più scuro.
 */
function Ranking({ items }: { items: MediaCardData[] }) {
  const { t, code } = useI18n();
  if (items.length === 0) return <EmptyState icon={Trophy} text={t("top.empty")} />;
  return (
    <ol className="grid gap-2 sm:grid-cols-2 columns:grid-cols-1" aria-label={t("top.ranking")}>
      {items.map((m, i) => {
        const episodes = airedEpisodeCount(m.status, m.nextEpisode?.episode ?? null) ?? m.episodes;
        return (
          <li key={m.anilistId} data-testid="top-item">
            <Link
              href={animeHref(m.anilistId)}
              aria-label={`${i + 1}. ${m.title}`}
              className="group relative isolate grid grid-cols-[40px_34px_minmax(0,1fr)_32px] items-center gap-3 overflow-hidden rounded-md border border-line bg-surface-100 py-1.5 pr-2.5 transition-colors duration-150 hover:border-line-strong"
            >
              <span aria-hidden className="absolute -inset-2 -z-20 opacity-45 blur-[3px] saturate-[1.1]">
                {/* Sfondo appena sfocato: basta una copertina piccola. */}
                {m.coverUrl && <Image src={m.coverUrl} alt="" fill sizes="128px" className="object-cover" />}
              </span>
              <span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-r from-scrim via-scrim/85 to-scrim/55" />
              <RankNumber n={i + 1} />
              <span className="relative h-12 w-8.5 overflow-hidden rounded-xs border border-line-strong">
                {m.coverUrl ? (
                  <Image src={m.coverUrl} alt="" fill sizes="34px" className="object-cover" />
                ) : (
                  <span className="block size-full bg-surface-200" />
                )}
              </span>
              <span className="min-w-0 space-y-0.5">
                <span className="block truncate text-ui leading-4.75 font-bold text-ink" title={m.title}>
                  {m.title}
                </span>
                <span className="flex items-center gap-x-2 overflow-hidden text-caption whitespace-nowrap text-ink-muted">
                  <ScoreBadge score={m.score} className="text-caption font-semibold text-ink-muted" />
                  <span>{code("format", m.format)}</span>
                  {m.status === "RELEASING" && (
                    <span className="inline-flex h-5 items-center rounded-xs border border-success-line bg-success-soft px-1 text-success">
                      <Radio aria-hidden className="size-3.5" />
                      <span className="sr-only">{t("media.airing")}</span>
                    </span>
                  )}
                  {episodes ? (
                    <span className="inline-flex h-5 items-center rounded-xs border border-line-strong bg-line px-1.5 text-mini leading-none font-bold text-ink tabular-nums">
                      {t("media.episodesShort", { n: episodes })}
                    </span>
                  ) : null}
                </span>
              </span>
              <span
                aria-hidden
                className="glass flex size-8 items-center justify-center rounded-full border border-line-strong transition-colors duration-150 group-hover:bg-primary group-hover:text-on-primary"
              >
                <Play className="size-3.5 fill-current" />
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Top anime (task 006, aspetto task 007): schede segmentate. Task 009: schede
 * e classifica in un unico riquadro sotto il titolo della sezione, così
 * titolo, schede e lista si leggono come un blocco. Task 011: ordine e scheda
 * aperta li decide chi la usa (Sempre / Settimana / Oggi, aperta su Settimana).
 */
export function TopAnimeTabs({ tabs, defaultTab }: { tabs: Tab[]; defaultTab?: string }) {
  const { t } = useI18n();
  return (
    <Tabs defaultValue={defaultTab ?? tabs[0]?.value}className="gap-3 rounded-lg border border-line bg-surface-100/50 p-2.5" data-testid="top-anime">
      <TabsList aria-label={t("top.period")} className="w-full max-w-none">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="flex-1">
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
