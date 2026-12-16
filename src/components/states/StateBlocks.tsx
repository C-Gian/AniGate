import { Inbox, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Stati standard di ogni sezione (SPEC §10, aspetto del task 007): caricamento,
 * vuoto, errore. Vuoto ed errore: cornice tratteggiata, icona in un disco,
 * una riga che dice cosa succede. `plain` toglie la cornice (dentro card e pannelli).
 */

export function LoadingState({ text = "Caricamento…", className }: { text?: string; className?: string }) {
  return (
    <p role="status" className={cn("flex items-center gap-3 py-8 text-body text-ink-muted", className)}>
      <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" />
      {text}
    </p>
  );
}

function Frame({
  icon: Icon,
  tone,
  title,
  text,
  detail,
  action,
  plain,
  className,
  role,
}: {
  icon: LucideIcon;
  tone: "muted" | "danger";
  title?: string;
  text: string;
  detail?: string;
  action?: React.ReactNode;
  plain?: boolean;
  className?: string;
  role?: "alert";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center gap-3 px-6 text-center",
        plain ? "py-8" : "rounded-lg border border-dashed border-line-strong py-10",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("flex size-14 items-center justify-center rounded-full bg-surface-200", tone === "danger" ? "text-danger" : "text-ink-muted")}
      >
        <Icon className="size-6" />
      </span>
      {title && <p className="text-[16px] leading-6 font-bold text-ink">{title}</p>}
      <p className={cn("max-w-md", title ? "text-ink-muted" : "text-ink")}>{text}</p>
      {detail && <p className="max-w-md text-caption break-words text-ink-subtle">{detail}</p>}
      {action}
    </div>
  );
}

export function EmptyState({
  text,
  title,
  icon = Inbox,
  action,
  plain,
  className,
}: {
  text: string;
  title?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  plain?: boolean;
  className?: string;
}) {
  return <Frame icon={icon} tone="muted" title={title} text={text} action={action} plain={plain} className={className} />;
}

export function ErrorState({
  text = "Dati non disponibili in questo momento.",
  detail,
  action,
  plain,
  className,
}: {
  text?: string;
  detail?: string;
  action?: React.ReactNode;
  plain?: boolean;
  className?: string;
}) {
  return <Frame role="alert" icon={TriangleAlert} tone="danger" text={text} detail={detail} action={action} plain={plain} className={className} />;
}

/** Messaggio in riga (esito di un form): successo o errore, sempre con icona e parola. */
export function InlineMessage({ kind, children, className }: { kind: "ok" | "error"; children: React.ReactNode; className?: string }) {
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={cn("text-body-sm font-medium", kind === "error" ? "text-danger" : "text-success", className)}
    >
      {children}
    </p>
  );
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
