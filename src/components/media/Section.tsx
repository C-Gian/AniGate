import Link from "next/link";

/** Contenitore di sezione con titolo ed eventuale "Vedi tutti": solo impaginazione. */
export function Section({
  title,
  id,
  children,
  moreHref,
  actions,
}: {
  title: string;
  id?: string;
  children: React.ReactNode;
  moreHref?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <div className="flex items-center gap-3">
          {actions}
          {moreHref && (
            <Link href={moreHref} className="text-sm hover:underline">
              Vedi tutti →
            </Link>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}
