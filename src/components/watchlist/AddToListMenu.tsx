"use client";

import { Check, ChevronDown, Plus } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { cn } from "@/lib/utils";
import { setWatchlistStateAction } from "@/app/_actions";
import { useI18n } from "@/components/i18n/I18nProvider";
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
 * `variant="compact"` (task 008): pillola piccola per la riga opzioni del player.
 */
export function AddToListMenu({
  mediaId,
  state,
  variant = "default",
  testId = "add-to-list",
}: {
  mediaId: number;
  state: WatchlistState | null;
  variant?: "default" | "hero" | "compact";
  testId?: string;
}) {
  const [pending, start] = useTransition();
  const { t } = useI18n();
  const [current, setCurrent] = useOptimistic(state);
  const choose = (next: WatchlistState | "none") =>
    start(async () => {
      setCurrent(next === "none" ? null : next);
      // Task 013: togliere una stagione di una serie con altri episodi visti
      // rimuove tutta la serie da To:Tally: il server chiede conferma.
      const result = await setWatchlistStateAction(mediaId, next);
      if (result.needsConfirm && window.confirm(t("totally.confirmRemove"))) await setWatchlistStateAction(mediaId, next, true);
    });
  const text = current ? WATCHLIST_LABELS[current] : t("list.add");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === "hero" ? (
          <Button
            variant="secondary"
            size="icon"
            disabled={pending}
            data-testid={testId}
            title={text}
            className={cn("size-11.5 rounded-sm", current && "border-brand bg-brand-soft")}
          >
            {current ? <Check aria-hidden /> : <Plus aria-hidden />}
            <span className="sr-only">{text}</span>
          </Button>
        ) : variant === "compact" ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            data-testid={testId}
            title={t("list.stateTitle")}
            className={cn(
              "h-7 gap-1.5 rounded-full border border-line px-2.5 text-caption font-semibold text-ink-muted hover:text-ink",
              current && "border-brand bg-brand-soft text-ink hover:bg-brand-soft",
            )}
          >
            {current ? <Check aria-hidden className="size-3.5 text-brand" /> : <Plus aria-hidden className="size-3.5" />}
            {text}
            <ChevronDown aria-hidden className="size-3.5 text-ink-muted" />
          </Button>
        ) : (
          <Button
            variant="soft"
            disabled={pending}
            data-testid={testId}
            className={cn(current && "border-brand bg-brand-soft hover:bg-brand-soft")}
          >
            {current ? <Check aria-hidden className="text-brand" /> : <Plus aria-hidden />}
            {text}
            <ChevronDown aria-hidden className="text-ink-muted" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={variant === "compact" ? "end" : "start"}>
        <DropdownMenuLabel>{t("list.label")}</DropdownMenuLabel>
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
              {t("list.remove")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
