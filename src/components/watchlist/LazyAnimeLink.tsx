"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { resolveAnilistAction } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
import { animeHref } from "@/lib/links";

/** Una risoluzione alla volta verso il server (task 014): le righe visibili si mettono in fila. */
let chain: Promise<unknown> = Promise.resolve();
function inLine<T>(run: () => Promise<T>): Promise<T> {
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}

/**
 * Titolo di una riga della Watchlist con il link all'anime AniList (task 014).
 * Se il collegamento è già in cache arriva dal server; altrimenti si chiede al
 * server (che legge prima la cache) solo quando la riga entra nello schermo,
 * una riga alla volta. Il link funziona anche prima: `/totally/open/<externalId>`
 * risolve al momento e reindirizza.
 */
export function LazyAnimeLink({ externalId, anilistId, title }: { externalId: string | null; anilistId: number | null | undefined; title: string }) {
  const { t } = useI18n();
  const [resolved, setResolved] = useState<number | null | undefined>(anilistId);
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (resolved !== undefined || !externalId || !ref.current) return;
    const node = ref.current;
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      void inLine(() => resolveAnilistAction(externalId))
        .then((id) => {
          if (!cancelled && id !== undefined) setResolved(id);
        })
        .catch(() => undefined);
    });
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [externalId, resolved]);

  const href = typeof resolved === "number" ? animeHref(resolved) : externalId ? `/totally/open/${encodeURIComponent(externalId)}` : "/watchlist";
  return (
    <>
      <Link ref={ref} href={href} prefetch={false} className="font-semibold text-ink transition-colors hover:text-brand" data-anilist={resolved ?? undefined}>
        {title}
      </Link>
      {resolved === null && <span className="ml-2 text-caption text-ink-subtle">{t("watchlist.notOnAniList")}</span>}
    </>
  );
}
