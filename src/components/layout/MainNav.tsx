import Image from "next/image";
import Link from "next/link";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/search", label: "Cerca" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/history", label: "Cronologia" },
  { href: "/notifications", label: "Notifiche" },
  { href: "/settings", label: "Impostazioni" },
];

export function MainNav({ unseen }: { unseen: number }) {
  return (
    <header className="border-b">
      <nav aria-label="Principale" className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-2 text-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Image src="/logo.svg" alt="" width={20} height={20} priority />
          AniStream
        </Link>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:underline">
            {l.label}
            {l.href === "/notifications" && unseen > 0 && (
              <span aria-label={`${unseen} non lette`} className="ml-1 rounded bg-primary px-1 text-xs text-primary-foreground">
                {unseen}
              </span>
            )}
          </Link>
        ))}
      </nav>
    </header>
  );
}
