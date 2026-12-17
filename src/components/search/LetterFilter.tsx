import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { LETTERS, type Letter } from "@/server/anilist/types";

/** Filtro per iniziale A-Z e "#" (task 006, aspetto task 007: lettera attiva bianca). `hrefFor(null)` = tutte. */
export async function LetterFilter({ current, hrefFor }: { current: Letter | undefined; hrefFor: (letter: Letter | null) => string }) {
  const item = (key: string, text: string, href: string, active: boolean) => (
    <li key={key} className="shrink-0">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "inline-flex h-8 min-w-8 items-center justify-center rounded-sm px-2 text-body-sm font-semibold transition-colors duration-150",
          active ? "bg-primary text-on-primary" : "text-ink-muted hover:bg-surface-200 hover:text-ink",
        )}
      >
        {text}
      </Link>
    </li>
  );
  const { t } = await getI18n();
  return (
    <nav aria-label={t("letters.label")}>
      <ul className="flex gap-0.5 overflow-x-auto scrollbar-none sm:flex-wrap">
        {item("all", t("letters.all"), hrefFor(null), !current)}
        {LETTERS.map((l) => item(l, l, hrefFor(l), current === l))}
      </ul>
    </nav>
  );
}
