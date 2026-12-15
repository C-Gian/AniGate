import Image from "next/image";
import Link from "next/link";
import { logoutAction } from "@/app/_actions/account";
import { NotificationBell, type BellItem } from "@/components/notifications/NotificationBell";
import { UserAvatar } from "@/components/profile/UserAvatar";
import { GlobalSearch } from "./GlobalSearch";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/search", label: "Cerca" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/history", label: "Cronologia" },
  { href: "/profile", label: "Profilo" },
  { href: "/settings", label: "Impostazioni" },
];

export type NavUser = { id: string; username: string; displayName: string };

/**
 * Navigazione principale: link, ricerca globale ("/"), campanella notifiche,
 * profilo. Senza account mostra solo accesso e registrazione.
 */
export function MainNav({ user, unseen, notifications }: { user: NavUser | null; unseen: number; notifications: BellItem[] }) {
  return (
    <header className="border-b">
      <nav aria-label="Principale" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <Image src="/logo.svg" alt="" width={20} height={20} priority />
          AniStream
        </Link>
        {user ? (
          <>
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="hover:underline">
                {l.label}
              </Link>
            ))}
            <div className="ml-auto flex flex-1 items-center justify-end gap-3">
              <GlobalSearch />
              <NotificationBell unseen={unseen} items={notifications} />
              <Link href="/profile" className="flex items-center gap-2 hover:underline" aria-label={`Profilo di ${user.displayName}`}>
                <UserAvatar userId={user.id} name={user.displayName} />
                <span className="leading-tight">
                  <span className="block">{user.displayName}</span>
                  <span className="block text-xs text-muted-foreground">
                    @<span data-testid="current-user">{user.username}</span>
                  </span>
                </span>
              </Link>
              <form action={logoutAction}>
                <button type="submit" className="hover:underline">
                  Esci
                </button>
              </form>
            </div>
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
