"use client";

import { Search, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "./GlobalSearch";

/**
 * Ricerca dell'header (task 012). Da 640 px in su la barra sta in mezzo
 * all'header come prima. Sotto i 640 px al suo posto c'è un'icona: la barra
 * si apre sopra tutto l'header, a tutta larghezza, con il pulsante per
 * chiuderla (anche Esc); si chiude da sola cambiando pagina. Un solo campo
 * di ricerca nella pagina.
 */
export function HeaderSearch() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (open) box.current?.querySelector("input")?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <>
      <div
        ref={box}
        className={cn(
          "min-w-0 flex-1 items-center justify-center sm:flex",
          open ? "flex max-sm:absolute max-sm:inset-0 max-sm:z-10 max-sm:gap-1 max-sm:rounded-full max-sm:bg-surface-100 max-sm:pr-1.5 max-sm:pl-2" : "hidden",
        )}
        onKeyDown={(e) => {
          // Esc con il menu dei risultati aperto chiude solo il menu (GlobalSearch fa preventDefault).
          if (e.key === "Escape" && open && !e.defaultPrevented) close();
        }}
      >
        <GlobalSearch />
        {open && (
          <Button variant="ghost" size="icon" className="shrink-0 text-ink sm:hidden" aria-label={t("search.close")} onClick={close}>
            <X aria-hidden />
          </Button>
        )}
      </div>
      <span aria-hidden className="flex-1 sm:hidden" />
      <Button
        ref={trigger}
        variant="ghost"
        size="icon"
        className="text-ink hover:text-ink sm:hidden"
        aria-label={t("search.open")}
        aria-expanded={open}
        onClick={() => setOpen(true)}
        data-testid="search-open"
      >
        <Search aria-hidden />
      </Button>
    </>
  );
}
