import { CircleUser, Database, Languages, ListTree, Server, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { PreferencesForm } from "@/components/settings/PreferencesForm";
import { ProviderTable } from "@/components/settings/ProviderTable";
import { ErrorState } from "@/components/states/StateBlocks";
import type { I18n, MessageKey } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { getPreferences } from "@/server/preferences";
import { listProviderStatus } from "@/server/settings";
import { linkProblems } from "@/server/watchlist";
import { clearCacheAction, runHealthCheckAction } from "../_actions";

/** Sezioni della pagina, nell'ordine: indice a sinistra e una scheda ciascuna (task 007). */
const SECTIONS: { id: string; title: MessageKey; icon: LucideIcon }[] = [
  { id: "s-account", title: "settings.account", icon: CircleUser },
  { id: "s-prefs", title: "settings.prefs", icon: SlidersHorizontal },
  { id: "s-totally", title: "settings.totally", icon: Languages },
  { id: "s-providers", title: "settings.providers", icon: Server },
  { id: "s-cache", title: "settings.cache", icon: Database },
  { id: "s-log", title: "logs.title", icon: ListTree },
];

function SettingsCard({ id, description, children, i18n: { t } }: { id: string; description?: React.ReactNode; children: React.ReactNode; i18n: I18n }) {
  const section = SECTIONS.find((x) => x.id === id);
  return (
    <section aria-labelledby={id} className="scroll-mt-24 space-y-5 rounded-lg border border-line bg-surface-100 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 id={id} className="text-title-md">
          {section && t(section.title)}
        </h2>
        {description && <p className="text-body-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}



export default async function SettingsPage() {
  const user = await requireUser();
  const r = await attempt(() => listProviderStatus());
  const prefs = await attempt(() => getPreferences(user));
  // Task 015: solo i problemi già noti (extra-watchlist e traduzioni in cache), nessun calcolo nuovo.
  const problems = await attempt(() => linkProblems(user));
  const i18n = await getI18n();
  const { t } = i18n;
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.settings")} />
      <div className="grid gap-6 columns:grid-cols-[var(--grid-settings)] columns:gap-8">
        <nav aria-label={t("settings.sections")} className="min-w-0 columns:sticky columns:top-24 columns:self-start">
          <ul className="flex gap-1 overflow-x-auto scrollbar-none columns:flex-col">
            {SECTIONS.map(({ id, title, icon: Icon }) => (
              <li key={id} className="shrink-0">
                <a
                  href={`#${id}`}
                  className="flex h-10 items-center gap-2.5 rounded-md px-3 text-body-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-surface-200 hover:text-ink"
                >
                  <Icon aria-hidden className="size-4" />
                  {t(title)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          {/* Task 011: niente riga "Signed in as" (Esci resta nel menu dell'avatar). Task 013: account To:Tally. */}
          <SettingsCard id="s-account" description={t("settings.accountTotally")} i18n={i18n}>
            <p className="text-body-sm text-ink-muted" data-testid="account-email">
              {user.email}
            </p>
          </SettingsCard>

          <SettingsCard id="s-prefs" description={t("settings.prefsDescription")} i18n={i18n}>
            {prefs.ok ? <PreferencesForm value={prefs.value} /> : <ErrorState detail={prefs.error} />}
          </SettingsCard>

          <SettingsCard id="s-totally" description={t("settings.totallyDescription")} i18n={i18n}>
            {problems.ok && problems.value.length === 0 ? (
              <p className="text-body-sm text-ink-muted">{t("mapping.allLinked")}</p>
            ) : (
              problems.ok && (
                <Button asChild variant="soft" className="w-fit">
                  <Link href="/settings/totally" data-testid="link-problems">
                    {t("mapping.titleCount", { count: problems.value.length })}
                  </Link>
                </Button>
              )
            )}
            {!problems.ok && <ErrorState detail={problems.error} />}
          </SettingsCard>

          <SettingsCard id="s-providers" i18n={i18n}>
            {r.ok ? <ProviderTable providers={r.value} /> : <ErrorState detail={r.error} />}
            <form action={runHealthCheckAction}>
              <Button type="submit" variant="soft">
                {t("settings.healthCheck")}
              </Button>
            </form>
          </SettingsCard>

          <SettingsCard id="s-cache" description={t("settings.cacheDescription")} i18n={i18n}>
            <form action={clearCacheAction}>
              <Button type="submit" variant="danger">
                {t("settings.clearCache")}
              </Button>
            </form>
          </SettingsCard>
          <SettingsCard id="s-log" i18n={i18n}>
            <Button asChild variant="soft"><Link href="/settings/logs">{t("logs.open")}</Link></Button>
          </SettingsCard>
        </div>
      </div>
    </div>
  );
}
