"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { MediaCard } from "@/components/media/MediaCard";
import { Section } from "@/components/media/Section";
import { Button } from "@/components/ui/button";
import type { AiringItem } from "@/server/anilist/types";

export function LatestEpisodesRow({ items }: { items: Pick<AiringItem, "media" | "episode">[] }) {
  const { t } = useI18n();
  const row = useRef<HTMLUListElement>(null);
  const rowId = useId();
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const update = () => {
      const previous = list.scrollLeft > 1;
      const next = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    if (list.firstElementChild) observer.observe(list.firstElementChild);
    list.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
    };
  }, [items.length]);

  function scrollPage(direction: -1 | 1) {
    const list = row.current;
    if (!list) return;
    const [first, second] = list.children;
    const width = first?.getBoundingClientRect().width ?? list.clientWidth;
    const step = first && second ? second.getBoundingClientRect().left - first.getBoundingClientRect().left : width;
    const visible = step > 0 ? Math.max(1, Math.floor((list.clientWidth + step - width) / step)) : 1;
    list.scrollBy({ left: direction * visible * step });
  }

  return (
    <Section id="h-latest" title={t("home.latest")} actions={(edges.previous || edges.next) && (
      <div className="flex items-center gap-1">
        <Button type="button" variant="soft" size="icon-sm" aria-label={t("home.latestPrevious")}
          aria-controls={rowId} disabled={!edges.previous} onClick={() => scrollPage(-1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <Button type="button" variant="soft" size="icon-sm" aria-label={t("home.latestNext")}
          aria-controls={rowId} disabled={!edges.next} onClick={() => scrollPage(1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
    )}>
      <ul ref={row} id={rowId} className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth scrollbar-none py-1 motion-reduce:scroll-auto">
        {items.map(({ media, episode }) => (
          <li key={media.anilistId} className="w-poster-sm shrink-0 snap-start sm:w-poster">
            <MediaCard media={media} episode={episode} sizes="(min-width: 640px) 230px, 124px" />
          </li>
        ))}
      </ul>
    </Section>
  );
}
