"use client";

import { Bell, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { markAllNotificationsSeenAction } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { watchHref } from "@/lib/links";

export type BellItem = { id: string; anilistId: number | null; title: string; episodeNumber: number; airingAt: string; seen: boolean };

/** Campanella dell'header (task 006, aspetto task 007): contatore non lette e pannello con le ultime notifiche. */
export function NotificationBell({ unseen, items }: { unseen: number; items: BellItem[] }) {
  const [open, setOpen] = useState(false);
  const { t, f } = useI18n();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-ink hover:text-ink"
          aria-label={unseen > 0 ? t("bell.labelUnseen", { count: unseen }) : t("bell.label")}
          data-testid="bell"
        >
          <Bell aria-hidden />
          {unseen > 0 && (
            <span
              data-testid="bell-count"
              className="absolute top-1 right-1 min-w-4.5 rounded-full bg-brand px-1 text-center text-micro leading-4.5 font-bold text-on-brand tabular-nums"
            >
              {unseen > 99 ? "99+" : unseen}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(392px,calc(100vw-2rem))] p-0" aria-label={t("bell.panel")}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="text-title-sm">
            {t("bell.label")}
            {unseen > 0 && <span className="ml-2 text-caption font-semibold text-brand tabular-nums">{t("bell.unseen", { count: unseen })}</span>}
          </p>
          {unseen > 0 && (
            <form action={markAllNotificationsSeenAction}>
              <Button type="submit" variant="ghost" size="sm" className="h-7 px-2.5 text-caption">
                {t("bell.markAll")}
              </Button>
            </form>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-ink-muted">{t("bell.empty")}</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto p-1.5">
            {items.map((n) => (
              <li key={n.id} data-testid="bell-item">
                <Link
                  href={n.anilistId ? watchHref(n.anilistId, n.episodeNumber) : "/notifications"}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-3 rounded-md px-2.5 py-2.5 transition-colors duration-150 hover:bg-surface-200"
                >
                  <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-sm bg-surface-200 text-ink-muted">
                    <Play className="size-4 fill-current" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-body-sm", n.seen ? "text-ink-muted" : "text-ink")}>
                      <strong className="font-bold text-ink">{n.title}</strong> — {t("bell.episode", { n: n.episodeNumber })}
                    </span>
                    <span className="mt-0.5 block text-caption text-ink-subtle">{f.dateTime(n.airingAt)}</span>
                  </span>
                  {!n.seen && (
                    <>
                      <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-brand" />
                      <span className="sr-only">{t("bell.unread")}</span>
                    </>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-line px-4 py-2.5 text-center">
          <Link href="/notifications" onClick={() => setOpen(false)} className="text-body-sm font-semibold text-brand hover:underline">
            {t("bell.seeAll")}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
