import { Suspense } from "react";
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
import { getCurrentUser, type User } from "@/server/account/current";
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

async function AccountNav({ user }: { user: User }) {
  const navUser: NavUser = { id: user.id, username: user.email, displayName: user.displayName };
  const [name, count, items] = await Promise.allSettled([
    getDisplayName(user), unseenCount(user), listNotifications(user, BELL_ITEMS),
  ]);
  if (name.status === "fulfilled") navUser.displayName = name.value;
  const bell: BellItem[] = items.status === "fulfilled" ? items.value : [];
  return <MainNav user={navUser} unseen={count.status === "fulfilled" ? count.value : 0} notifications={bell} />;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const [user, { locale, t }] = await Promise.all([getCurrentUser().catch(() => null), getI18n()]);
  return (
    <html lang={locale} className={cn("dark h-full antialiased", poppins.variable)}>
      <body className="flex min-h-full flex-col">
        <I18nProvider locale={locale} messages={DICTIONARIES[locale]}>
          <a href="#main-content" className="sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:not-sr-only focus:rounded-md focus:bg-surface-100 focus:p-3">
            {t("nav.skip")}
          </a>
          {user ? (
            <Suspense fallback={<div className="mt-3 h-header shrink-0" />}>
              <AccountNav user={user} />
            </Suspense>
          ) : <MainNav user={null} unseen={0} notifications={[]} />}
          {user && <LeavePlayerRefresh />}
          <main id="main-content" tabIndex={-1} className={cn(CONTAINER, "flex-1 pt-6 pb-16 outline-none")}>{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}
