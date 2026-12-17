import type { Metadata } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";
import { MainNav, type NavUser } from "@/components/layout/MainNav";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import type { BellItem } from "@/components/notifications/NotificationBell";
import { SyncRefresher } from "@/components/sync/SyncRefresher";
import { DICTIONARIES } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";
import { listNotifications, unseenCount } from "@/server/notifications";
import "./globals.css";

/** Font locali (SPEC §15, task 007): il browser li chiede solo a localhost. */
const jakarta = localFont({
  src: [
    { path: "./fonts/PlusJakartaSans-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/PlusJakartaSans-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/PlusJakartaSans-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/PlusJakartaSans-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/PlusJakartaSans-800.woff2", weight: "800", style: "normal" },
    { path: "./fonts/PlusJakartaSans-800-italic.woff2", weight: "800", style: "italic" },
  ],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrains = localFont({
  src: [
    { path: "./fonts/JetBrainsMono-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/JetBrainsMono-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-jetbrains",
  display: "swap",
  preload: false,
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: "AniStream", description: t("meta.description") };
}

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
  const { locale } = await getI18n();
  return (
    <html lang={locale} className={cn("dark h-full antialiased", jakarta.variable, jetbrains.variable)}>
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={locale} messages={DICTIONARIES[locale]}>
          <MainNav user={navUser} unseen={unseen} notifications={bell} />
          {user && <SyncRefresher />}
          <main className={cn(CONTAINER, "flex-1 pt-6 pb-16")}>{children}</main>
          {user && <SiteFooter />}
        </I18nProvider>
      </body>
    </html>
  );
}
