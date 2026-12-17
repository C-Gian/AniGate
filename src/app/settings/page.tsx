import { CircleUser, Database, HardDrive, RefreshCw, Server, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { ImportForm } from "@/components/settings/ImportForm";
import { PairForm } from "@/components/settings/PairForm";
import { PeerTable } from "@/components/settings/PeerTable";
import { PasswordForm } from "@/components/profile/ProfileForms";
import { PreferencesForm } from "@/components/settings/PreferencesForm";
import { ProviderTable } from "@/components/settings/ProviderTable";
import { ErrorState } from "@/components/states/StateBlocks";
import type { I18n, MessageKey } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { getPreferences } from "@/server/preferences";
import { listProviderStatus } from "@/server/settings";
import { getSyncOverview } from "@/server/sync/overview";
import { clearCacheAction, runHealthCheckAction } from "../_actions";
import { logoutAction } from "../_actions/account";
import { cancelPairingCodeAction, generatePairingCodeAction, syncNowAction } from "../_actions/sync";

/** Sezioni della pagina, nell'ordine: indice a sinistra e una scheda ciascuna (task 007). */
const SECTIONS: { id: string; title: MessageKey; icon: LucideIcon }[] = [
  { id: "s-account", title: "settings.account", icon: CircleUser },
  { id: "s-prefs", title: "settings.prefs", icon: SlidersHorizontal },
  { id: "s-sync", title: "settings.sync", icon: RefreshCw },
  { id: "s-backup", title: "settings.backup", icon: HardDrive },
  { id: "s-providers", title: "settings.providers", icon: Server },
  { id: "s-cache", title: "settings.cache", icon: Database },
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

const DT = "text-overline text-ink-subtle uppercase";
const DD = "mt-1 text-body-sm font-semibold text-ink";


export default async function SettingsPage() {
  const user = await requireUser();
  const r = await attempt(() => listProviderStatus());
  const sync = await attempt(() => getSyncOverview());
  const prefs = await attempt(() => getPreferences(user.id));
  const i18n = await getI18n();
  const { t, f } = i18n;
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.settings")} />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label={t("settings.sections")} className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto scrollbar-none lg:flex-col">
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
          <SettingsCard id="s-account" i18n={i18n}>
            <form action={logoutAction} className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-body text-ink-muted">
                {t("settings.signedInAs")} <strong className="font-semibold text-ink">{user.username}</strong>
              </p>
              <Button type="submit" variant="soft">
                {t("nav.signOut")}
              </Button>
            </form>
            <div className="space-y-4 border-t border-line pt-5" role="region" aria-labelledby="s-password">
              <div className="space-y-1">
                <h3 id="s-password" className="text-title-sm">
                  {t("password.title")}
                </h3>
                <p className="text-body-sm text-ink-muted">{t("password.description")}</p>
              </div>
              <PasswordForm />
            </div>
          </SettingsCard>

          <SettingsCard id="s-prefs" description={t("settings.prefsDescription")} i18n={i18n}>
            {prefs.ok ? <PreferencesForm value={prefs.value} /> : <ErrorState detail={prefs.error} />}
          </SettingsCard>

          <SettingsCard
            id="s-sync"
            i18n={i18n}
            description={t("settings.syncDescription")}
          >
            {sync.ok ? (
              <div className="space-y-6">
                <dl className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3">
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>{t("settings.thisDevice")}</dt>
                    <dd className={DD} data-testid="device-name">
                      {sync.value.device.name}
                    </dd>
                  </div>
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>{t("settings.syncService")}</dt>
                    <dd className={DD} data-testid="sync-server-status">
                      {t("settings.port", { port: sync.value.device.port })}, {t(`settings.server.${sync.value.device.server.status}`)}
                      {sync.value.device.server.error ? ` (${sync.value.device.server.error})` : ""}
                    </dd>
                  </div>
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>{t("settings.mdns")}</dt>
                    <dd className={DD}>
                      {t(`settings.mdns.${sync.value.device.mdns.status}`)}
                      {sync.value.device.mdns.error ? ` (${sync.value.device.mdns.error})` : ""}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-title-sm">{t("settings.pairedDevices")}</h3>
                    <form action={syncNowAction}>
                      <Button type="submit" size="sm" variant="soft">
                        <RefreshCw aria-hidden /> {t("settings.syncNow")}
                      </Button>
                    </form>
                  </div>
                  <PeerTable peers={sync.value.peers} />
                </div>

                <div className="space-y-4 border-t border-line pt-6">
                  <div className="space-y-1">
                    <h3 className="text-title-sm">{t("settings.pairNew")}</h3>
                    <p className="text-body-sm text-ink-muted">{t("settings.pairHelp")}</p>
                  </div>
                  {sync.value.pairingCode ? (
                    <div className="flex flex-wrap items-center gap-4 rounded-md border border-brand bg-brand-soft px-4 py-3">
                      <span className="text-body-sm text-ink-muted">
                        {t("settings.code")}{" "}
                        <strong data-testid="pairing-code" className="font-mono text-title-lg tracking-[.12em] text-ink">
                          {sync.value.pairingCode.code}
                        </strong>
                      </span>
                      <span className="text-caption text-ink-muted">{t("settings.validUntil", { date: f.dateTime(sync.value.pairingCode.expiresAt) })}</span>
                      <form action={cancelPairingCodeAction} className="ml-auto">
                        <Button type="submit" size="sm" variant="ghost">
                          {t("common.cancel")}
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <form action={generatePairingCodeAction}>
                      <Button type="submit" variant="soft">
                        {t("settings.showCode")}
                      </Button>
                    </form>
                  )}
                  <PairForm discovered={sync.value.discovered} />
                </div>
              </div>
            ) : (
              <ErrorState detail={sync.error} />
            )}
          </SettingsCard>

          <SettingsCard id="s-backup" description={t("settings.backupDescription")} i18n={i18n}>
            <Button asChild variant="soft" className="w-fit">
              <a href="/api/account/export" download>
                {t("settings.export")}
              </a>
            </Button>
            <div className="border-t border-line pt-5">
              <ImportForm />
            </div>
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
        </div>
      </div>
    </div>
  );
}
