"use client";

import { Search } from "lucide-react";
import { useEffect, useRef } from "react";

/** Il tasto "/" mette a fuoco la ricerca, tranne mentre si scrive in un altro campo. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Barra di ricerca globale dell'header (task 006): form GET verso /search. */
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
    <form action="/search" method="get" role="search" aria-label="Ricerca globale" className="relative w-full max-w-sm">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={ref}
        type="search"
        name="q"
        aria-label="Cerca anime"
        placeholder="Cerca anime…"
        aria-keyshortcuts="/"
        className="h-8 w-full rounded-md border bg-transparent pr-8 pl-8 text-sm"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border px-1 text-xs text-muted-foreground">/</kbd>
    </form>
  );
}
