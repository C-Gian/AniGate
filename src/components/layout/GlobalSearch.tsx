"use client";

import { Search } from "lucide-react";
import Form from "next/form";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { animeHref } from "@/lib/links";

/** Il tasto "/" mette a fuoco la ricerca, tranne mentre si scrive in un altro campo. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Task 008: menu dei risultati da 2 caratteri, dopo 250 ms di pausa nella scrittura. */
const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

type Suggestion = { anilistId: number; title: string; coverUrl: string | null; year: number | null; format: string | null };
type Results = { status: "loading" } | { status: "ok"; items: Suggestion[] } | { status: "error" };

function isSuggestions(data: unknown): data is { items: Suggestion[] } {
  return typeof data === "object" && data !== null && "items" in data && Array.isArray(data.items);
}

/**
 * Barra di ricerca globale dell'header (task 006, aspetto task 007). Task 008:
 * mentre si scrive compare il menu con i risultati (poster, titolo, anno e
 * formato) da /api/search/suggest su localhost; frecce per scegliere, Invio su
 * un risultato evidenziato apre il titolo, Esc chiude. Invio senza selezione
 * apre /search come prima, con navigazione client (`next/form`).
 * Task 009: su /search il campo mostra la q dell'URL; uscendo da /search o
 * aprendo un risultato dal menu il campo si svuota e il menu si chiude.
 */
function SearchField() {
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = pathname === "/search" ? (searchParams.get("q") ?? "") : "";
  const listId = useId();
  const { t, code } = useI18n();
  const [value, setValue] = useState(urlQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<Record<string, Results>>({});
  // Copia per l'effetto: leggere lo stato lì lo farebbe ripartire (e annullare la sua richiesta).
  const known = useRef<Record<string, Results>>({});
  // Ultimi risultati arrivati: restano nel menu mentre si caricano quelli del testo nuovo (niente sfarfallio).
  const [lastOk, setLastOk] = useState<{ query: string; items: Suggestion[] } | null>(null);
  const store = (q: string, r: Results | undefined) => {
    const next = { ...known.current };
    if (r) next[q] = r;
    else delete next[q];
    known.current = next;
    setResults(next);
    if (r?.status === "ok") setLastOk({ query: q, items: r.items });
  };
  const location = `${pathname}?q=${urlQuery}`;
  const [syncedWith, setSyncedWith] = useState(location);

  const query = value.trim();
  const enough = query.length >= MIN_CHARS;
  const current = enough ? results[query] : undefined;
  const pending = current === undefined || current.status === "loading";
  const related = (a: string, b: string) => a.toLowerCase().startsWith(b.toLowerCase()) || b.toLowerCase().startsWith(a.toLowerCase());
  const previous = pending && lastOk && related(query, lastOk.query) ? lastOk.items : null;
  const items = current?.status === "ok" ? current.items : (previous ?? []);
  const showMenu = open && enough && (current !== undefined || previous !== null);

  // Cambio pagina o ricerca (risultato scelto, Invio, link, indietro): il campo segue l'URL e il menu si chiude.
  if (syncedWith !== location) {
    setSyncedWith(location);
    setValue(urlQuery);
    setOpen(false);
    setActive(-1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('[role="dialog"], [role="menu"]'))) return;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Debounce: la richiesta parte 250 ms dopo l'ultimo tasto; i testi già cercati restano in memoria
  // (gli errori no: riscrivendo lo stesso testo si riprova).
  useEffect(() => {
    const seen = known.current[query];
    if (!enough || (seen && seen.status !== "error")) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      store(query, { status: "loading" });
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const data: unknown = await res.json();
        store(query, res.ok && isSuggestions(data) ? { status: "ok", items: data.items } : { status: "error" });
      } catch {
        // Annullata perché il testo è cambiato: si potrà richiedere. Altrimenti server non raggiungibile.
        store(query, controller.signal.aborted ? undefined : { status: "error" });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enough, query]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (showMenu) e.preventDefault();
      close();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!showMenu || items.length === 0) {
        setOpen(true);
        return;
      }
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = active + step;
      const index = next < -1 ? items.length - 1 : next >= items.length ? -1 : next;
      setActive(index);
      if (index >= 0) document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter" && showMenu && active >= 0 && items[active]) {
      e.preventDefault();
      const target = items[active];
      close();
      setValue("");
      router.push(animeHref(target.anilistId));
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <Form
      action="/search"
      role="search"
      aria-label={t("search.global")}
      className="relative w-full max-w-160"
      onSubmit={close}
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-subtle" />
      <input
        ref={ref}
        type="search"
        name="q"
        role="combobox"
        aria-label={t("search.label")}
        aria-autocomplete="list"
        aria-expanded={showMenu}
        aria-controls={showMenu ? listId : undefined}
        aria-activedescendant={showMenu && items[active] ? optionId(active) : undefined}
        placeholder={t("search.placeholder")}
        aria-keyshortcuts="/"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          // Un clic su un risultato sposta il focus dentro il menu: non chiudere prima del clic.
          if (!e.currentTarget.form?.contains(e.relatedTarget)) close();
        }}
        onKeyDown={onKeyDown}
        className="h-10 w-full rounded-full border border-line bg-surface-200 pr-10 pl-10 text-body text-ink transition-[border-color,box-shadow] duration-150 outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-xs border border-line-strong bg-surface-300 px-1.5 text-mini leading-4 text-ink-muted sm:block">
        /
      </kbd>
      {showMenu && (
        <div
          data-testid="search-suggestions"
          className="absolute inset-x-0 top-[calc(100%+8px)] z-50 max-h-[75dvh] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface-100 p-1.5 text-ink shadow-pop duration-150 animate-in fade-in-0 zoom-in-95"
        >
          {pending && items.length === 0 && (
            <div role="status" aria-busy="true" data-testid="search-suggestions-loading" className="space-y-1">
              <span className="sr-only">{t("search.searching")}</span>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 px-2 py-1.5">
                  <Skeleton className="h-11.5 w-8 shrink-0 rounded-xs" />
                  <span className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-2/3 rounded-full" />
                    <Skeleton className="h-3 w-1/3 rounded-full" />
                  </span>
                </div>
              ))}
            </div>
          )}
          {current?.status === "error" && (
            <p role="status" className="px-2.5 py-2 text-body-sm text-ink-muted">
              {t("search.suggestError")}
            </p>
          )}
          {current?.status === "ok" && items.length === 0 && (
            <p role="status" className="px-2.5 py-2 text-body-sm text-ink-muted">
              {t("search.noResultsFor", { query })}
            </p>
          )}
          <ul id={listId} role="listbox" aria-label={t("search.results")} aria-busy={pending} className={cn(items.length === 0 && "hidden")}>
            {items.map((s, i) => {
              const meta = [s.year ? String(s.year) : null, code("format", s.format)].filter((v) => v && v !== "—").join(" · ");
              return (
                <li key={s.anilistId} id={optionId(i)} role="option" aria-selected={i === active}>
                  <Link
                    href={animeHref(s.anilistId)}
                    tabIndex={-1}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => {
                      close();
                      setValue("");
                    }}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-2 py-1.5 outline-none transition-colors duration-150",
                      i === active ? "bg-surface-300" : "hover:bg-surface-200",
                    )}
                  >
                    <span className="relative h-11.5 w-8 shrink-0 overflow-hidden rounded-xs bg-surface-200">
                      {s.coverUrl && <Image src={s.coverUrl} alt="" fill sizes="32px" className="object-cover" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-body-sm font-semibold text-ink">{s.title}</span>
                      {meta && <span className="block text-caption text-ink-muted">{meta}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {items.length > 0 && (
            <p className="border-t border-line px-2.5 pt-1.5 pb-0.5 text-caption text-ink-subtle">
              {t("search.enterHint")}
            </p>
          )}
        </div>
      )}
    </Form>
  );
}

/**
 * `useSearchParams` va dentro un confine Suspense: il segnaposto ha la stessa
 * misura del campo, così l'header non si sposta.
 */
export function GlobalSearch() {
  return (
    <Suspense fallback={<div className="h-10 w-full max-w-160 rounded-full border border-line bg-surface-200" aria-hidden />}>
      <SearchField />
    </Suspense>
  );
}
