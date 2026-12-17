import { Inbox, TriangleAlert, type LucideIcon } from "lucide-react";
import { T } from "@/components/i18n/I18nProvider";
import { cn } from "@/lib/utils";

/**
 * Stati standard di ogni sezione (SPEC §10, aspetto del task 007): vuoto ed
 * errore (il caricamento usa gli skeleton, task 009). Vuoto ed errore: cornice tratteggiata, icona in un disco,
 * una riga che dice cosa succede. `plain` toglie la cornice (dentro card e pannelli).
 */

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
  title?: React.ReactNode;
  text: React.ReactNode;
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
  text: React.ReactNode;
  title?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  plain?: boolean;
  className?: string;
}) {
  return <Frame icon={icon} tone="muted" title={title} text={text} action={action} plain={plain} className={className} />;
}

export function ErrorState({
  text = <T k="state.error" />,
  detail,
  action,
  plain,
  className,
}: {
  text?: React.ReactNode;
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
