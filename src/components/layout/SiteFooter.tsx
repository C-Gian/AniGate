import Link from "next/link";
import { currentSeason } from "@/server/anilist/api";
import { searchHref } from "@/lib/links";

/** Footer (task 006): scorciatoie verso la ricerca con i filtri già impostati e lo schedule della home. */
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
    <footer className="border-t">
      <nav aria-label="Footer" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm">
        <span className="font-semibold">AniStream</span>
        <ul className="flex flex-wrap gap-4">
          {links.map((l) => (
            <li key={l.label}>
              <Link href={l.href} className="hover:underline">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
