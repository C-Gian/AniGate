import Link from "next/link";
import { cn } from "@/lib/utils";
import { currentSeason } from "@/server/anilist/api";
import { searchHref } from "@/lib/links";
import { CONTAINER } from "./container";
import { Logo } from "./Logo";

/** Footer (task 006, aspetto task 007): card di chiusura con le scorciatoie verso la ricerca filtrata e lo schedule. */
export function SiteFooter() {
  const { season, year } = currentSeason();
  const links = [
    { label: "Questa stagione", href: searchHref({ season, year, sort: "POPULARITY_DESC" }) },
    { label: "In arrivo", href: searchHref({ status: "NOT_YET_RELEASED", sort: "POPULARITY_DESC" }) },
    { label: "Film", href: searchHref({ format: "MOVIE", sort: "POPULARITY_DESC" }) },
    { label: "Serie TV", href: searchHref({ format: "TV", sort: "POPULARITY_DESC" }) },
    { label: "Schedule", href: "/#schedule" },
  ];
  return (
    <footer className={cn(CONTAINER, "pb-8")}>
      <nav
        aria-label="Footer"
        className="flex flex-col gap-4 rounded-xl border border-line bg-surface-100 px-6 py-5 md:flex-row md:items-center md:justify-between"
      >
        <Logo />
        <ul className="flex flex-wrap gap-1">
          {links.map((l) => (
            <li key={l.label}>
              <Link
                href={l.href}
                className="inline-flex h-8 items-center rounded-full px-3 text-body-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-surface-200 hover:text-ink"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
