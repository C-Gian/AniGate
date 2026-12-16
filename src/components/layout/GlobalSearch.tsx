"use client";

import { Search } from "lucide-react";
import { useEffect, useRef } from "react";

/** Il tasto "/" mette a fuoco la ricerca, tranne mentre si scrive in un altro campo. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Barra di ricerca globale dell'header (task 006, aspetto task 007): form GET verso /search. */
export function GlobalSearch() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <form action="/search" method="get" role="search" aria-label="Ricerca globale" className="relative w-full max-w-[560px]">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-ink-subtle" />
      <input
        ref={ref}
        type="search"
        name="q"
        aria-label="Cerca anime"
        placeholder="Cerca anime…"
        aria-keyshortcuts="/"
        className="h-10 w-full rounded-full border border-line bg-surface-200 pr-10 pl-10 text-body text-ink transition-[border-color,box-shadow] duration-150 outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand-soft focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-xs border border-line-strong bg-surface-300 px-1.5 font-mono text-[11px] leading-4 text-ink-muted sm:block">
        /
      </kbd>
    </form>
  );
}
