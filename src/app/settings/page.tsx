import { CircleUser, Database, HardDrive, RefreshCw, Server, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { ImportForm } from "@/components/settings/ImportForm";
import { PairForm } from "@/components/settings/PairForm";
import { PeerTable } from "@/components/settings/PeerTable";
import { PreferencesForm } from "@/components/settings/PreferencesForm";
import { ProviderTable } from "@/components/settings/ProviderTable";
import { ErrorState } from "@/components/states/StateBlocks";
import { formatDateTime } from "@/lib/labels";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { getPreferences } from "@/server/preferences";
import { listProviderStatus } from "@/server/settings";
import { getSyncOverview } from "@/server/sync/overview";
import { clearCacheAction, runHealthCheckAction } from "../_actions";
import { logoutAction } from "../_actions/account";
import { cancelPairingCodeAction, generatePairingCodeAction, syncNowAction } from "../_actions/sync";

/** Sezioni della pagina, nell'ordine: indice a sinistra e una scheda ciascuna (task 007). */
const SECTIONS: { id: string; title: string; icon: LucideIcon }[] = [
  { id: "s-account", title: "Account", icon: CircleUser },
  { id: "s-prefs", title: "Preferenze", icon: SlidersHorizontal },
  { id: "s-sync", title: "Sincronizzazione", icon: RefreshCw },
  { id: "s-backup", title: "Backup", icon: HardDrive },
  { id: "s-providers", title: "Stato provider", icon: Server },
  { id: "s-cache", title: "Cache", icon: Database },
];

function SettingsCard({ id, description, children }: { id: string; description?: React.ReactNode; children: React.ReactNode }) {
  const section = SECTIONS.find((x) => x.id === id);
  return (
    <section aria-labelledby={id} className="scroll-mt-24 space-y-5 rounded-lg border border-line bg-surface-100 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 id={id} className="text-title-md">
          {section?.title}
        </h2>
        {description && <p className="text-body-sm text-ink-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

const DT = "text-overline text-ink-subtle uppercase";
const DD = "mt-1 text-body-sm font-semibold text-ink";

const SERVER_LABELS = { stopped: "non avviato", listening: "in ascolto", error: "errore" } as const;
const MDNS_LABELS = { off: "disattivato", on: "attivo", error: "errore" } as const;

export default async function SettingsPage() {
  const user = await requireUser();
  const r = await attempt(() => listProviderStatus());
  const sync = await attempt(() => getSyncOverview());
  const prefs = await attempt(() => getPreferences(user.id));
  return (
    <div className="space-y-6">
      <PageHeader title="Impostazioni" />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Sezioni delle impostazioni" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto scrollbar-none lg:flex-col">
            {SECTIONS.map(({ id, title, icon: Icon }) => (
              <li key={id} className="shrink-0">
                <a
                  href={`#${id}`}
                  className="flex h-10 items-center gap-2.5 rounded-md px-3 text-body-sm font-semibold text-ink-muted transition-colors duration-150 hover:bg-surface-200 hover:text-ink"
                >
                  <Icon aria-hidden className="size-4" />
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6">
          <SettingsCard id="s-account">
            <form action={logoutAction} className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-body text-ink-muted">
                Connesso come <strong className="font-semibold text-ink">{user.username}</strong>
              </p>
              <Button type="submit" variant="soft">
                Esci
              </Button>
            </form>
          </SettingsCard>

          <SettingsCard id="s-prefs" description="Valgono su tutti i dispositivi associati.">
            {prefs.ok ? <PreferencesForm value={prefs.value} /> : <ErrorState detail={prefs.error} />}
          </SettingsCard>

          <SettingsCard
            id="s-sync"
            description={
              <>
                Con lo stesso account ritrovi watchlist, progresso, cronologia, notifiche e preferenze sugli altri PC della rete di casa. Il
                servizio di sync è l&apos;unica parte che parla con la rete locale (solo indirizzi privati); l&apos;app resta su localhost.
              </>
            }
          >
            {sync.ok ? (
              <div className="space-y-6">
                <dl className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-3">
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>Questo dispositivo</dt>
                    <dd className={DD} data-testid="device-name">
                      {sync.value.device.name}
                    </dd>
                  </div>
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>Servizio di sync</dt>
                    <dd className={DD} data-testid="sync-server-status">
                      porta {sync.value.device.port}, {SERVER_LABELS[sync.value.device.server.status]}
                      {sync.value.device.server.error ? ` (${sync.value.device.server.error})` : ""}
                    </dd>
                  </div>
                  <div className="bg-surface-100 px-4 py-3">
                    <dt className={DT}>Scoperta mDNS</dt>
                    <dd className={DD}>
                      {MDNS_LABELS[sync.value.device.mdns.status]}
                      {sync.value.device.mdns.error ? ` (${sync.value.device.mdns.error})` : ""}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-title-sm">Dispositivi associati</h3>
                    <form action={syncNowAction}>
                      <Button type="submit" size="sm" variant="soft">
                        <RefreshCw aria-hidden /> Sincronizza ora
                      </Button>
                    </form>
                  </div>
                  <PeerTable peers={sync.value.peers} />
                </div>

                <div className="space-y-4 border-t border-line pt-6">
                  <div className="space-y-1">
                    <h3 className="text-title-sm">Associa un nuovo dispositivo</h3>
                    <p className="text-body-sm text-ink-muted">
                      Su un dispositivo genera il codice, sull&apos;altro scegli il dispositivo (o scrivi il suo IP) e inserisci il codice.
                    </p>
                  </div>
                  {sync.value.pairingCode ? (
                    <div className="flex flex-wrap items-center gap-4 rounded-md border border-brand bg-brand-soft px-4 py-3">
                      <span className="text-body-sm text-ink-muted">
                        Codice:{" "}
                        <strong data-testid="pairing-code" className="font-mono text-title-lg tracking-[.12em] text-ink">
                          {sync.value.pairingCode.code}
                        </strong>
                      </span>
                      <span className="text-caption text-ink-muted">valido fino alle {formatDateTime(sync.value.pairingCode.expiresAt)}</span>
                      <form action={cancelPairingCodeAction} className="ml-auto">
                        <Button type="submit" size="sm" variant="ghost">
                          Annulla
                        </Button>
                      </form>
                    </div>
                  ) : (
                    <form action={generatePairingCodeAction}>
                      <Button type="submit" variant="soft">
                        Mostra codice di associazione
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

          <SettingsCard id="s-backup" description="Esporta o importa i dati di questo account (watchlist, progresso, notifiche, preferenze) in un file JSON.">
            <Button asChild variant="soft" className="w-fit">
              <a href="/api/account/export" download>
                Esporta JSON
              </a>
            </Button>
            <div className="border-t border-line pt-5">
              <ImportForm />
            </div>
          </SettingsCard>

          <SettingsCard id="s-providers">
            {r.ok ? <ProviderTable providers={r.value} /> : <ErrorState detail={r.error} />}
            <form action={runHealthCheckAction}>
              <Button type="submit" variant="soft">
                Esegui health check ora
              </Button>
            </form>
          </SettingsCard>

          <SettingsCard id="s-cache" description="Svuota la cache di AniList, episodi e sorgenti.">
            <form action={clearCacheAction}>
              <Button type="submit" variant="danger">
                Svuota cache
              </Button>
            </form>
          </SettingsCard>
        </div>
      </div>
    </div>
  );
}
