"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { markAllNotificationsSeenAction } from "@/app/_actions";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateTime } from "@/lib/labels";
import { watchHref } from "@/lib/links";

export type BellItem = { id: string; anilistId: number; title: string; episodeNumber: number; airingAt: string; seen: boolean };

/** Campanella dell'header (task 006): contatore non lette e pannello a tendina con le ultime notifiche. */
export function NotificationBell({ unseen, items }: { unseen: number; items: BellItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unseen > 0 ? `Notifiche, ${unseen} non lette` : "Notifiche"} data-testid="bell">
          <Bell aria-hidden />
          {unseen > 0 && (
            <span data-testid="bell-count" className="absolute -top-1 -right-1 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
              {unseen > 99 ? "99+" : unseen}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" aria-label="Pannello notifiche">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifiche</span>
          {unseen > 0 && (
            <form action={markAllNotificationsSeenAction}>
              <Button type="submit" variant="ghost" size="xs">
                Segna tutte come lette
              </Button>
            </form>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">Nessuna notifica.</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto text-sm">
            {items.map((n) => (
              <li key={n.id} data-testid="bell-item">
                <Link href={watchHref(n.anilistId, n.episodeNumber)} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-accent">
                  <span className={n.seen ? "" : "font-semibold"}>
                    {n.title} — episodio {n.episodeNumber}
                  </span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(n.airingAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t px-3 py-2 text-right">
          <Link href="/notifications" onClick={() => setOpen(false)} className="text-sm hover:underline">
            Vedi tutte
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
