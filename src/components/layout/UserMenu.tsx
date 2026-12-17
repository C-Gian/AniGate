"use client";

import { Bookmark, ChevronDown, History, LogOut, Settings, User } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { logoutAction } from "@/app/_actions/account";
import { UserAvatar } from "@/components/profile/UserAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/i18n/I18nProvider";
import type { MessageKey } from "@/i18n";
import type { NavUser } from "./MainNav";

const LINKS: { href: string; label: MessageKey; icon: typeof User }[] = [
  { href: "/profile", label: "nav.profile", icon: User },
  { href: "/watchlist", label: "nav.watchlist", icon: Bookmark },
  { href: "/history", label: "nav.history", icon: History },
  { href: "/settings", label: "nav.settings", icon: Settings },
];

/**
 * Menu dell'avatar (SPEC §10, task 007): avatar, nick e @nome utente sul
 * pulsante; nel menu la navigazione ed Esci. Esci invia il form di logout
 * (server action) fuori dal menu, così funziona anche a menu chiuso.
 */
export function UserMenu({ user }: { user: NavUser }) {
  const logout = useRef<HTMLFormElement>(null);
  const { t } = useI18n();
  return (
    <>
      <form ref={logout} action={logoutAction} hidden />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          data-testid="user-menu"
          aria-label={t("nav.accountMenu", { name: user.displayName })}
          className="flex cursor-pointer items-center gap-2.5 rounded-full py-1 pr-2 pl-1 transition-colors duration-150 hover:bg-surface-200 aria-expanded:bg-surface-200"
        >
          <UserAvatar userId={user.id} name={user.displayName} size={36} />
          <span className="hidden max-w-36 text-left leading-tight md:block">
            <span className="block truncate text-body-sm font-semibold text-ink">{user.displayName}</span>
            <span className="block truncate text-caption text-ink-subtle">
              @<span data-testid="current-user">{user.username}</span>
            </span>
          </span>
          <ChevronDown aria-hidden className="hidden size-4 text-ink-subtle md:block" />
        </DropdownMenuTrigger>
        {/* Non si chiude se un altro menu che si sta chiudendo riporta il focus al suo pulsante; click fuori ed Esc lo chiudono. */}
        <DropdownMenuContent align="end" className="w-62" onFocusOutside={(e) => e.preventDefault()}>
          <DropdownMenuLabel className="pb-2 normal-case">
            <span className="block truncate text-body-sm font-semibold tracking-normal text-ink">{user.displayName}</span>
            <span className="block truncate text-caption font-medium tracking-normal text-ink-subtle">@{user.username}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {LINKS.map(({ href, label, icon: Icon }) => (
            <DropdownMenuItem key={href} asChild>
              <Link href={href}>
                <Icon aria-hidden />
                {t(label)}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="danger" onSelect={() => logout.current?.requestSubmit()}>
            <LogOut aria-hidden />
            {t("nav.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
