import Link from "next/link";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { NotificationBell, type BellItem } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/ui/button";
import { CONTAINER } from "./container";
import { HeaderSearch } from "./HeaderSearch";
import { Logo } from "./Logo";
import { UserMenu } from "./UserMenu";

export type NavUser = { id: string; username: string; displayName: string };

/**
 * Header (SPEC §10, task 007): barra di vetro flottante con logo, ricerca
 * globale ("/"), campanella e menu dell'avatar (che porta tutta la
 * navigazione). Senza account: logo, Entra e Registrati. Task 012: sotto i
 * 640 px logo (solo icona), icona della ricerca che apre la barra a tutta
 * larghezza, campanella e avatar; tutto centrato in verticale.
 */
export async function MainNav({ user, unseen, notifications }: { user: NavUser | null; unseen: number; notifications: BellItem[] }) {
  const { t } = await getI18n();
  return (
    <header className="sticky top-3 z-40 mt-3">
      <div className={CONTAINER}>
        <nav
          aria-label={t("nav.main")}
          className="glass relative flex h-header items-center gap-1 rounded-full border border-line pr-2 pl-3 sm:gap-4 sm:pl-5"
        >
          <Link href="/" aria-label={t("nav.home")} className="flex h-10 shrink-0 items-center rounded-full px-1">
            <Logo wordmarkClassName={cn(user && "hidden sm:inline")} />
          </Link>
          {user ? (
            <>
              <HeaderSearch />
              <div className="flex shrink-0 items-center gap-1">
                <NotificationBell unseen={unseen} items={notifications} />
                <UserMenu user={user} />
              </div>
            </>
          ) : (
            <div className="ml-auto flex items-center gap-1">
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">{t("auth.signIn")}</Link>
              </Button>
              <Button asChild variant="soft" size="sm">
                <Link href="/register">{t("auth.signUp")}</Link>
              </Button>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
