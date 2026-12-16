import Link from "next/link";
import { cn } from "@/lib/utils";
import { NotificationBell, type BellItem } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/ui/button";
import { CONTAINER } from "./container";
import { GlobalSearch } from "./GlobalSearch";
import { Logo } from "./Logo";
import { UserMenu } from "./UserMenu";

export type NavUser = { id: string; username: string; displayName: string };

/**
 * Header (SPEC §10, task 007): barra di vetro flottante con logo, ricerca
 * globale ("/"), campanella e menu dell'avatar (che porta tutta la
 * navigazione). Senza account: logo, Entra e Registrati.
 */
export function MainNav({ user, unseen, notifications }: { user: NavUser | null; unseen: number; notifications: BellItem[] }) {
  return (
    <header className="sticky top-3 z-40 mt-3">
      <div className={CONTAINER}>
        <nav
          aria-label="Principale"
          className="glass flex h-header items-center gap-2 rounded-full border border-line pr-2 pl-4 sm:gap-4 sm:pl-5"
        >
          <Link href="/" aria-label="AniStream, home" className="shrink-0 rounded-full">
            <Logo wordmarkClassName={cn(user && "hidden sm:inline")} />
          </Link>
          {user ? (
            <>
              <div className="flex min-w-0 flex-1 justify-center">
                <GlobalSearch />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <NotificationBell unseen={unseen} items={notifications} />
                <UserMenu user={user} />
              </div>
            </>
          ) : (
            <div className="ml-auto flex items-center gap-1">
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">Entra</Link>
              </Button>
              <Button asChild variant="soft" size="sm">
                <Link href="/register">Registrati</Link>
              </Button>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
