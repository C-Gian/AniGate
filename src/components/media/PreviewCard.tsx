"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { stateColors, WATCHLIST_ICONS, WATCHLIST_LABEL_KEYS } from "@/lib/watchlist-states";
import { cn } from "@/lib/utils";
import { PreviewPanel } from "./PreviewPanel";
import { createPreviewStore, PreviewStoreContext, useTitleState, type CardHint } from "./preview-store";

function createSession() {
  let active: { close: () => void; mode: Mode } | null = null;
  return {
    store: createPreviewStore(),
    activate(close: () => void, mode: Mode) {
      // Lo scroll con tastiera può portare una card diversa sotto il mouse fermo.
      if (mode === "hover" && active?.mode === "explicit") return false;
      if (active?.close !== close) active?.close();
      active = { close, mode };
      return true;
    },
    release(close: () => void) {
      if (active?.close === close) active = null;
    },
  };
}
const Session = createContext<ReturnType<typeof createSession> | null>(null);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [session] = useState(createSession);
  return <Session value={session}><PreviewStoreContext value={session.store}>{children}</PreviewStoreContext></Session>;
}

type Mode = "hover" | "explicit";

/** Posizione fissa fuori dalle righe con overflow. Il pannello può cambiare
 * altezza dopo il caricamento o la scelta della lista. */
function position(card: HTMLElement, panel: HTMLElement) {
  const rect = card.getBoundingClientRect();
  const gap = 8;
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const right = rect.right + gap;
  const left = rect.left - gap - w;
  const x = width < 640 ? (width - w) / 2
    : right + w <= width - gap ? right
    : left >= gap || rect.left > width - rect.right ? left : right;
  const y = rect.top + (rect.height - h) / 2;
  panel.style.left = Math.max(gap, Math.min(x, width - gap - w)) + "px";
  panel.style.top = (width < 640 ? height - gap - h : Math.max(gap, Math.min(y, height - gap - h))) + "px";
}

export function PreviewCard({ media, children, compact = false, className }: {
  media: CardHint; children: ReactNode; compact?: boolean; className?: string;
}) {
  const { t } = useI18n();
  const session = useContext(Session)!;
  const id = media.anilistId;
  const { store, title, observe } = useTitleState(id);
  const value = useSyncExternalStore(store.subscribe, () => store.get(id), () => undefined);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [mode, setMode] = useState<Mode | null>(null);
  const cancel = () => window.clearTimeout(timer.current);
  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setMode(null);
  }, []);
  function show(next: Mode) {
    cancel();
    if (!session.activate(close, next)) return;
    setMode(next);
    void store.load(id);
  }
  function leave() {
    cancel();
    if (mode === "hover") timer.current = window.setTimeout(close, 180);
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!mode) return;
    session.activate(close, mode);
    return () => session.release(close);
  }, [mode, session, close]);
  const track = useCallback((content: HTMLDivElement | null) => {
    const anchor = card.current;
    if (!anchor || !content) return;
    position(anchor, content);
    const update = () => {
      if (!anchor.getClientRects().length) close();
      else position(anchor, content);
    };
    const observer = new ResizeObserver(update);
    observer.observe(content);
    observer.observe(anchor);
    const visibility = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) close(); });
    visibility.observe(anchor);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [close]);

  const state = title?.state;
  const Icon = WATCHLIST_ICONS[state ?? "none"];
  const stateLabel = state ? t(WATCHLIST_LABEL_KEYS[state]) : undefined;
  return (
    <div
      ref={card}
      className={cn("group/preview relative min-w-0", className)}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || e.buttons || mode || !card.current?.contains(e.target as Node)) return;
        cancel();
        timer.current = window.setTimeout(() => show("hover"), 400);
      }}
      onPointerEnter={cancel}
      onPointerLeave={leave}
      onPointerDown={cancel}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a")) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault();
          show("explicit");
        }
      }}
    >
      {children}
      <button
        ref={observe}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={!!mode}
        aria-label={[t("preview.open", { title: media.title }), stateLabel].filter(Boolean).join(", ")}
        title={stateLabel}
        onClick={() => mode === "explicit" ? close() : show("explicit")}
        className={cn(
          "absolute right-0 grid size-10 place-items-center rounded-full transition-opacity duration-150",
          compact ? "top-1/2 -translate-y-1/2" : "top-0",
          !state && !compact && "opacity-0 group-hover/preview:opacity-100 focus-visible:opacity-100 any-pointer-coarse:opacity-100",
        )}
      >
        <span className={cn("glass grid size-7 place-items-center rounded-full border border-line-strong", state && [stateColors[state], "text-surface-0"])}>
          <Icon aria-hidden className="size-4" />
        </span>
      </button>
      {mode && (
        <Dialog.Root open modal={false} onOpenChange={(open) => { if (!open) close(); }}>
          <Dialog.Portal>
            <Dialog.Content
              ref={track}
              aria-describedby={undefined}
              className="fixed z-50 max-h-[calc(100dvh-16px)] w-[min(352px,calc(100vw-16px))] overflow-y-auto overscroll-contain rounded-lg border border-line-strong bg-surface-100 p-4 text-ink shadow-pop outline-hidden animate-in fade-in-0 zoom-in-95 duration-150"
              onOpenAutoFocus={(e) => {
                if (mode === "hover") e.preventDefault();
              }}
              onCloseAutoFocus={(e) => e.preventDefault()}
              onEscapeKeyDown={() => card.current?.querySelector("a")?.focus({ preventScroll: true })}
              onInteractOutside={(e) => {
                if (card.current?.contains(e.target as Node)) e.preventDefault();
              }}
              onPointerEnter={cancel}
              onPointerLeave={leave}
              onKeyDown={(e) => { if (e.key === "Tab") setMode("explicit"); }}
            >
              <Dialog.Close aria-label={t("preview.close")} className="absolute top-1 right-1 grid size-10 place-items-center rounded-full text-ink-muted hover:text-ink">
                <X aria-hidden className="size-4" />
              </Dialog.Close>
              <PreviewPanel hint={media} value={value} store={store} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
