"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useOptimistic, useState, useTransition } from "react";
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
import type { MessageKey } from "@/i18n";
import { stateColors, WATCHLIST_ICONS, WATCHLIST_LABEL_KEYS, WATCHLIST_STATES, type WatchlistState } from "@/lib/watchlist-states";
import { useTitleState } from "@/components/media/preview-store";

type Outcome = Awaited<ReturnType<typeof setWatchlistStateAction>>;

/** Testo breve dell'esito di una scrittura (task 014, punto 6). */
export function outcomeText(o: Outcome, t: (key: MessageKey, vars?: Record<string, string | number>) => string): { text: string; error: boolean } | null {
  switch (o.result) {
    // Task 015: se va tutto bene nessun messaggio, cambia solo lo stato.
    case "serverState":
      return { text: t(o.state === "completed" ? "list.keptCompleted" : "list.keptState", { state: t(WATCHLIST_LABEL_KEYS[o.state]) }), error: false };
    case "localOnly":
      return { text: t("list.localOnly"), error: false };
    case "queued":
      return { text: t("list.queued"), error: false };
    case "onHoldNotAllowed":
      return { text: t("list.onHoldNotAllowed"), error: true };
    case "error":
      return { text: t("list.error", { error: o.message }), error: true };
    default:
      return null;
  }
}

/**
 * "Aggiungi alla lista" con menu delle 5 liste di To:Tally (e "Rimuovi" se il
 * titolo è già in una lista). Task 015: sotto il menu solo i messaggi utili
 * ("Non collegato a To:Tally", "in coda", stato tenuto dal server o l'errore);
 * per i titoli solo su AniGate (`extraOnly`) "On hold" è disattivato. Aspetto (task 007): `soft` con chevron; in una lista mostra il
 * suo nome con la spunta su fondo accento tenue. `variant="hero"`: solo icona,
 * vetro, angoli `sm` da 46px (sopra il banner); il nome resta per i lettori di schermo.
 * `variant="compact"` (task 008): pillola piccola per la riga opzioni del player.
 */
export function AddToListMenu({
  mediaId,
  anilistId,
  state,
  extraOnly = false,
  variant = "default",
  testId = "add-to-list",
}: {
  mediaId: number;
  anilistId: number;
  state?: WatchlistState | null;
  /** Titolo senza ID TMDB (solo su AniGate): "On hold" non si può scegliere. */
  extraOnly?: boolean;
  variant?: "default" | "hero" | "compact";
  testId?: string;
}) {
  const [pending, start] = useTransition();
  const { t } = useI18n();
  const { store, title, observe } = useTitleState(anilistId);
  const [current, setCurrent] = useOptimistic(title ? title.state : state ?? null);
  useEffect(() => {
    if (state !== undefined) store.seedTitle(anilistId, { state, extraOnly });
  }, [store, anilistId, state, extraOnly]);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => {
    if (!message || message.error) return;
    const timer = setTimeout(() => setMessage(null), 6_000);
    return () => clearTimeout(timer);
  }, [message]);
  const choose = (next: WatchlistState | "none", confirmed = false): void =>
    start(async () => {
      setMessage(null);
      // Lo stato ottimistico si imposta prima dell'attesa (dentro la transizione); "Rimuovi" solo dopo la conferma.
      if (next !== "none" || confirmed) setCurrent(next === "none" ? null : next);
      const result = await setWatchlistStateAction(mediaId, next, confirmed);
      if (result.result === "needsConfirm") {
        // Task 014: rimuovere un titolo con ID TMDB toglie la serie da To:Tally (anche dall'app): conferma.
        if (window.confirm(t("totally.confirmRemove"))) choose(next, true);
        return;
      }
      // Stato tenuto da To:Tally (task 015): il menu mostra quello vero.
      const updated = result.result === "serverState" ? result.state
        : ["saved", "queued", "localOnly"].includes(result.result) ? (next === "none" ? null : next)
        : undefined;
      if (updated !== undefined) {
        store.setTitle(anilistId, {
          state: updated,
          extraOnly: result.result === "localOnly" || (result.result === "queued" && (title?.extraOnly ?? extraOnly)),
        });
      }
      setMessage(outcomeText(result, t));
    });
  const text = current ? t(WATCHLIST_LABEL_KEYS[current]) : t("list.add");
  const Icon = WATCHLIST_ICONS[current ?? "none"];
  const icon = (
    <span className={cn("inline-grid size-5 shrink-0 place-items-center rounded-full", current && [stateColors[current], "text-surface-0"])}>
      <Icon aria-hidden className="size-3.5" />
    </span>
  );
  return (
    <span ref={observe} className="relative inline-flex">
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
              {icon}
              <span className="sr-only">{text}</span>
            </Button>
          ) : variant === "compact" ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              data-testid={testId}
              title={text}
              className={cn(
                "h-7 gap-1.5 rounded-full border border-line px-2.5 text-caption font-semibold text-ink-muted hover:text-ink",
                current && "border-brand bg-brand-soft text-ink hover:bg-brand-soft",
              )}
            >
              {icon}
              {text}
              <ChevronDown aria-hidden className="size-3.5 text-ink-muted" />
            </Button>
          ) : (
            <Button
              variant="soft"
              disabled={pending}
              data-testid={testId}
              title={text}
              className={cn(current && "border-brand bg-brand-soft hover:bg-brand-soft")}
            >
              {icon}
              {text}
              <ChevronDown aria-hidden className="text-ink-muted" />
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={variant === "compact" ? "end" : "start"}>
          <DropdownMenuLabel>{t("list.label")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={current ?? ""} onValueChange={(v) => choose(v as WatchlistState)}>
            {WATCHLIST_STATES.map((s) => {
              const off = (title?.extraOnly ?? extraOnly) && s === "onhold";
              return (
                <DropdownMenuRadioItem key={s} value={s} disabled={off} title={off ? t("list.onHoldUnavailable") : undefined}>
                  {t(WATCHLIST_LABEL_KEYS[s])}
                </DropdownMenuRadioItem>
              );
            })}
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
      {message && (
        <span
          role={message.error ? "alert" : "status"}
          data-testid={`${testId}-outcome`}
          className={cn(
            "absolute top-full z-10 mt-1.5 w-max max-w-72 rounded-xs bg-surface-100/95 px-2 py-1 text-caption shadow-sm",
            variant === "compact" ? "right-0 text-right" : "left-0",
            message.error ? "text-danger" : "text-ink-muted",
          )}
        >
          {message.text}
        </span>
      )}
    </span>
  );
}
