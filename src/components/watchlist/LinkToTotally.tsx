"use client";

import { Link2, Link2Off, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { searchCatalogAction, setManualLinkAction, type CatalogChoice } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
import { CoverImage } from "@/components/media/CoverImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Task 015, punti 2c e 2d. Titolo senza collegamento: "Non collegato a
 * To:Tally" (con il motivo nel tooltip) e "Collega a To:Tally", che apre una
 * piccola ricerca nel catalogo (query già scritta col titolo). Scegliendo un
 * risultato si salva `tmdbLink.<anilistId>` e il titolo passa nella libreria.
 * Collegamento manuale già salvato: "Scollega".
 */
export function LinkToTotally({
  anilistId,
  query,
  extraOnly,
  manual,
  testId = "totally-link",
}: {
  anilistId: number;
  query: string;
  extraOnly: boolean;
  /** Collegamento scelto a mano (`tv:<id>`), se c'è. */
  manual: string | null;
  testId?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(query);
  const [items, setItems] = useState<CatalogChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = (q: string) =>
    start(async () => {
      setError(null);
      const res = await searchCatalogAction(q);
      if ("error" in res) {
        setItems(null);
        setError(res.error);
      } else setItems(res.items);
    });
  const save = (externalId: string | null) =>
    start(async () => {
      setError(null);
      const res = await setManualLinkAction(anilistId, externalId);
      if (res.result === "error") {
        setError(res.message);
        return;
      }
      setOpen(false);
      router.refresh();
    });

  if (!extraOnly && !manual) return null;
  if (manual)
    return (
      <span className="inline-flex items-center gap-1.5 text-caption text-ink-muted" data-testid={testId}>
        {t("link.manual", { id: manual })}
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => save(null)} data-testid={`${testId}-unlink`}>
          <Link2Off aria-hidden />
          {t("link.unlink")}
        </Button>
        {error && <span className="text-danger">{error}</span>}
      </span>
    );

  return (
    <span className="inline-flex items-center gap-1.5 text-caption" data-testid={testId}>
      <span className="text-ink-subtle" title={t("link.notLinkedHint")}>
        {t("link.notLinked")}
      </span>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next && items === null) search(text);
        }}
      >
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="sm" data-testid={`${testId}-open`}>
            <Link2 aria-hidden />
            {t("link.link")}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-96" align="end">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) search(text);
            }}
          >
            <Input value={text} onChange={(e) => setText(e.target.value)} aria-label={t("link.search")} maxLength={100} data-testid={`${testId}-query`} />
            <Button type="submit" variant="secondary" size="icon" disabled={pending} aria-label={t("link.search")}>
              <Search aria-hidden />
            </Button>
          </form>
          {error && <p className="mt-2 text-caption text-danger">{error}</p>}
          {items && items.length === 0 && <p className="mt-3 text-caption text-ink-muted">{t("link.noResults")}</p>}
          {items && items.length > 0 && (
            <ul className="mt-3 flex max-h-80 flex-col gap-1 overflow-y-auto" data-testid={`${testId}-results`}>
              {items.map((i) => (
                <li key={i.externalId}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => save(i.externalId)}
                    className="flex w-full items-center gap-3 rounded-sm p-1.5 text-left hover:bg-surface-200 disabled:opacity-60"
                  >
                    <span className="w-8 shrink-0">
                      <CoverImage src={i.artworkUrl} alt="" width={32} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-sm font-semibold">{i.title}</span>
                      <span className="text-caption text-ink-muted">
                        {i.year ?? "—"} · {i.externalId}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>
    </span>
  );
}
