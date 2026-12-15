import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/_actions/account";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/search", label: "Cerca" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/history", label: "Cronologia" },
  { href: "/notifications", label: "Notifiche" },
  { href: "/settings", label: "Impostazioni" },
];

/** Navigazione principale; senza account mostra solo accesso e registrazione. */
export function MainNav({ unseen, username }: { unseen: number; username: string | null }) {
  return (
    <header className="border-b">
      <nav aria-label="Principale" className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-2 text-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Image src="/logo.svg" alt="" width={20} height={20} priority />
          AniStream
        </Link>
        {username ? (
          <>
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
            <form action={logoutAction} className="ml-auto flex items-center gap-2">
              <span data-testid="current-user" className="text-muted-foreground">
                {username}
              </span>
              <button type="submit" className="hover:underline">
                Esci
              </button>
            </form>
          </>
        ) : (
          <>
            <Link href="/login" className="hover:underline">
              Entra
            </Link>
            <Link href="/register" className="hover:underline">
              Registrati
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
