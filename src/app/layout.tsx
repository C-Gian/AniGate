import type { Metadata } from "next";
import { connection } from "next/server";
import { MainNav, type NavUser } from "@/components/layout/MainNav";
import { SiteFooter } from "@/components/layout/SiteFooter";
import type { BellItem } from "@/components/notifications/NotificationBell";
import { SyncRefresher } from "@/components/sync/SyncRefresher";
import { getCurrentUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";
import { listNotifications, unseenCount } from "@/server/notifications";
import "./globals.css";

export const metadata: Metadata = {
  title: "AniStream",
  description: "Catalogo e player locale.",
};

/** Notifiche nel pannello della campanella. */
const BELL_ITEMS = 8;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Rendering sempre dinamico: il nonce CSP cambia a ogni richiesta (SPEC §9.1).
  await connection();
  const user = await getCurrentUser().catch(() => null);
  let navUser: NavUser | null = null;
  let unseen = 0;
  let bell: BellItem[] = [];
  if (user) {
    navUser = { id: user.id, username: user.username, displayName: user.username };
    try {
      navUser.displayName = getDisplayName(user.id, user.username);
      unseen = unseenCount(user.id);
      bell = listNotifications(user.id, BELL_ITEMS);
    } catch {
      // Header senza dati extra: la pagina mostra comunque il suo stato.
    }
  }
  return (
    <html lang="it" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col">
        <MainNav user={navUser} unseen={unseen} notifications={bell} />
        {user && <SyncRefresher />}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
        {user && <SiteFooter />}
      </body>
    </html>
  );
}
