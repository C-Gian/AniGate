"use client";

import { Bookmark, ChevronDown } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { setWatchlistStateAction } from "@/app/_actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";

/** "Aggiungi alla lista" con menu delle 4 liste (e "Rimuovi" se il titolo è già in una lista). */
export function AddToListMenu({ mediaId, state, size = "default" }: { mediaId: number; state: WatchlistState | null; size?: "default" | "sm" }) {
  const [pending, start] = useTransition();
  const [current, setCurrent] = useOptimistic(state);
  const choose = (next: WatchlistState | "none") =>
    start(async () => {
      setCurrent(next === "none" ? null : next);
      await setWatchlistStateAction(mediaId, next);
    });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size={size} disabled={pending} data-testid="add-to-list">
          <Bookmark aria-hidden />
          {current ? WATCHLIST_LABELS[current] : "Aggiungi alla lista"}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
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
            <DropdownMenuItem onSelect={() => choose("none")}>Rimuovi dalla lista</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
