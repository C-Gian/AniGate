import type { Metadata } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";
import { cn } from "@/lib/utils";
import { CONTAINER } from "@/components/layout/container";
import { MainNav, type NavUser } from "@/components/layout/MainNav";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import type { BellItem } from "@/components/notifications/NotificationBell";
import { LeavePlayerRefresh } from "@/components/player/LeavePlayerRefresh";
import { DICTIONARIES } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";
import { listNotifications, unseenCount } from "@/server/notifications";
import "./globals.css";

/**
 * L'unico font dell'app (task 011), deciso solo qui: Poppins locale (SPEC §15),
 * il browser lo chiede solo a localhost. Diventa la variabile CSS `--font-sans`
 * che il tema usa per tutto (globals.css). Cambiare font = cambiare questi file.
 */
const poppins = localFont({
  src: [
    { path: "./fonts/Poppins-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Poppins-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Poppins-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Poppins-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Poppins-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: "AniGate", description: t("meta.description") };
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
    navUser = { id: user.id, username: user.email, displayName: user.displayName };
    // Task 013: nick e notifiche da To:Tally; se non risponde, header senza dati extra.
    const [name, count, items] = await Promise.allSettled([getDisplayName(user), unseenCount(user), listNotifications(user, BELL_ITEMS)]);
    if (name.status === "fulfilled") navUser.displayName = name.value;
    if (count.status === "fulfilled") unseen = count.value;
    if (items.status === "fulfilled") bell = items.value;
  }
  const { locale } = await getI18n();
  return (
    <html lang={locale} className={cn("dark h-full antialiased", poppins.variable)}>
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={locale} messages={DICTIONARIES[locale]}>
          <MainNav user={navUser} unseen={unseen} notifications={bell} />
          {user && <LeavePlayerRefresh />}
          <main className={cn(CONTAINER, "flex-1 pt-6 pb-16")}>{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}
