import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { T } from "@/components/i18n/I18nProvider";
import { cn } from "@/lib/utils";

/** Link "Vedi tutti →" del design: pillola con bordo `line`, 28px. */
export const moreLinkClass =
  "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-caption font-semibold text-ink-muted transition-colors duration-150 hover:bg-surface-200 hover:text-ink";

/**
 * Contenitore di sezione (task 006, aspetto task 007): titolo 18/700 (o
 * pillola con icona, `icon`), tag facoltativo (HOT, IN ARRIVO), azioni e
 * "Vedi tutti" a destra. Solo impaginazione.
 */
export function Section({
  title,
  id,
  children,
  moreHref,
  actions,
  icon: Icon,
  tag,
  note,
  className,
}: {
  title: React.ReactNode;
  id?: string;
  children: React.ReactNode;
  moreHref?: string;
  actions?: React.ReactNode;
  icon?: LucideIcon;
  tag?: React.ReactNode;
  note?: string;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-4", className)}>
      <div className="flex min-h-[34px] flex-wrap items-center gap-3">
        <h2
          id={id}
          className={cn(
            "text-title-md text-ink",
            Icon && "inline-flex h-[34px] items-center gap-2 rounded-full border border-line bg-surface-100 px-3.5 text-[14px] leading-none",
          )}
        >
          {Icon && <Icon aria-hidden className="size-4 text-ink-muted" />}
          {title}
        </h2>
        {tag}
        {note && <span className="text-caption text-ink-subtle">{note}</span>}
        {(actions || moreHref) && (
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {actions}
            {moreHref && (
              <Link href={moreHref} className={moreLinkClass}>
                <T k="common.seeAll" />
              </Link>
            )}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}
