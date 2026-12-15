import Link from "next/link";
import { LETTERS, type Letter } from "@/server/anilist/types";

/** Filtro per iniziale A-Z e "#" (task 006). `hrefFor(null)` = tutte. */
export function LetterFilter({ current, hrefFor }: { current: Letter | undefined; hrefFor: (letter: Letter | null) => string }) {
  const item = (key: string, text: string, href: string, active: boolean) => (
    <li key={key}>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`inline-block min-w-7 rounded px-1.5 py-0.5 text-center text-sm ${active ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
      >
        {text}
      </Link>
    </li>
  );
  return (
    <nav aria-label="Iniziale del titolo">
      <ul className="flex flex-wrap gap-1">
        {item("all", "Tutte", hrefFor(null), !current)}
        {LETTERS.map((l) => item(l, l, hrefFor(l), current === l))}
      </ul>
    </nav>
  );
}
