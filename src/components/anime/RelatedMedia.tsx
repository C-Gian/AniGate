"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import type { FranchiseItem } from "@/server/anilist/api";
import { useI18n } from "@/components/i18n/I18nProvider";
import { animeHref } from "@/lib/links";
import { seasonLabels } from "@/lib/seasons";

/**
 * "Stagioni e correlati" (task 006; task 009: riquadri semplici): uno per
 * titolo con etichetta breve e anno, in ordine cronologico, cliccabili, la
 * stagione corrente evidenziata. Senza altri titoli non compare nulla.
 */
export function SeasonTiles({ items }: { items: FranchiseItem[] }) {
  const { t, code } = useI18n();
  if (items.length <= 1) return null;
  const labels = seasonLabels(items);
  return (
    <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto scrollbar-none px-1 pb-1" data-testid="seasons" aria-label={t("seasons.title")}>
      {items.map((m) => {
        const l = labels.get(m.anilistId);
        const text = l?.kind === "season" ? t("seasons.season", { n: l.number }) : code("format", l?.format);
        const year = m.startDate?.slice(0, 4) ?? (m.seasonYear ? String(m.seasonYear) : null);
        return (
          <li key={m.anilistId} className="shrink-0 snap-start">
            <Link
              href={animeHref(m.anilistId)}
              title={m.title}
              aria-current={m.current ? "true" : undefined}
              data-testid="season-tile"
              className={cn(
                "flex h-14 min-w-24 flex-col justify-center rounded-md border px-3 transition-colors duration-150",
                m.current ? "border-brand bg-brand-soft text-ink" : "border-line bg-surface-200 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <span className="text-body-sm font-bold text-ink">{text}</span>
              <span className="font-mono text-caption">{year ?? "—"}</span>
              <span className="sr-only">: {m.title}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
