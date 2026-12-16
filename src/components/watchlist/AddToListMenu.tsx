"use client";

import { Check, ChevronDown, Plus } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";
import { setWatchlistStateAction } from "@/app/_actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";

/**
 * "Aggiungi alla lista" con menu delle 4 liste (e "Rimuovi" se il titolo è già
 * in una lista). Aspetto (task 007): `soft` con chevron; in una lista mostra il
 * suo nome con la spunta su fondo accento tenue. `variant="hero"`: solo icona,
 * vetro, angoli `sm` da 46px (sopra il banner); il nome resta per i lettori di schermo.
 */
export function AddToListMenu({ mediaId, state, variant = "default" }: { mediaId: number; state: WatchlistState | null; variant?: "default" | "hero" }) {
  const [pending, start] = useTransition();
  const [current, setCurrent] = useOptimistic(state);
  const choose = (next: WatchlistState | "none") =>
    start(async () => {
      setCurrent(next === "none" ? null : next);
      await setWatchlistStateAction(mediaId, next);
    });
  const text = current ? WATCHLIST_LABELS[current] : "Aggiungi alla lista";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === "hero" ? (
          <Button
            variant="secondary"
            size="icon"
            disabled={pending}
            data-testid="add-to-list"
            title={text}
            className={cn("size-[46px] rounded-sm", current && "border-brand bg-brand-soft")}
          >
            {current ? <Check aria-hidden /> : <Plus aria-hidden />}
            <span className="sr-only">{text}</span>
          </Button>
        ) : (
          <Button
            variant="soft"
            disabled={pending}
            data-testid="add-to-list"
            className={cn(current && "border-brand bg-brand-soft hover:bg-brand-soft")}
          >
            {current ? <Check aria-hidden className="text-brand" /> : <Plus aria-hidden />}
            {text}
            <ChevronDown aria-hidden className="text-ink-muted" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Lista</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current ?? ""} onValueChange={(v) => choose(v as WatchlistState)}>
          {WATCHLIST_STATES.map((s) => (
            <DropdownMenuRadioItem key={s} value={s}>
              {WATCHLIST_LABELS[s]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {current && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="danger" onSelect={() => choose("none")}>
              Rimuovi dalla lista
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
