import { Button } from "@/components/ui/button";
import { ImportForm } from "@/components/settings/ImportForm";
import { PairForm } from "@/components/settings/PairForm";
import { PeerTable } from "@/components/settings/PeerTable";
import { PreferencesForm } from "@/components/settings/PreferencesForm";
import { ProviderTable } from "@/components/settings/ProviderTable";
import { Section } from "@/components/media/Section";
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

const SERVER_LABELS = { stopped: "non avviato", listening: "in ascolto", error: "errore" } as const;
const MDNS_LABELS = { off: "disattivato", on: "attivo", error: "errore" } as const;

export default async function SettingsPage() {
  const user = await requireUser();
  const r = await attempt(() => listProviderStatus());
  const sync = await attempt(() => getSyncOverview());
  const prefs = await attempt(() => getPreferences(user.id));
  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold">Impostazioni</h1>

      <Section id="s-account" title="Account">
        <form action={logoutAction} className="flex items-center gap-3 text-sm">
          <span>
            Connesso come <strong>{user.username}</strong>
          </span>
          <Button type="submit" variant="ghost" size="sm">
            Esci
          </Button>
        </form>
      </Section>

      <Section id="s-prefs" title="Preferenze">
        {prefs.ok ? <PreferencesForm value={prefs.value} /> : <ErrorState detail={prefs.error} />}
      </Section>

      <Section id="s-sync" title="Sincronizzazione">
        {sync.ok ? (
          <div className="space-y-6 text-sm">
            <p className="text-muted-foreground">
              Con lo stesso account ritrovi watchlist, progresso, cronologia, notifiche e preferenze sugli altri PC della
              rete di casa. Il servizio di sync è l&apos;unica parte che parla con la rete locale (solo indirizzi privati);
              l&apos;app resta su localhost.
            </p>
            <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt>Questo dispositivo</dt>
              <dd data-testid="device-name">{sync.value.device.name}</dd>
              <dt>Servizio di sync</dt>
              <dd data-testid="sync-server-status">
                porta {sync.value.device.port}, {SERVER_LABELS[sync.value.device.server.status]}
                {sync.value.device.server.error ? ` (${sync.value.device.server.error})` : ""}
              </dd>
              <dt>Scoperta mDNS</dt>
              <dd>
                {MDNS_LABELS[sync.value.device.mdns.status]}
                {sync.value.device.mdns.error ? ` (${sync.value.device.mdns.error})` : ""}
              </dd>
            </dl>

            <div className="space-y-2">
              <h3 className="font-medium">Dispositivi associati</h3>
              <PeerTable peers={sync.value.peers} />
              <form action={syncNowAction}>
                <Button type="submit" size="sm" variant="secondary">
                  Sincronizza ora
                </Button>
              </form>
            </div>

            <div className="space-y-2">
              <h3 className="font-medium">Associa un nuovo dispositivo</h3>
              <p className="text-muted-foreground">
                Su un dispositivo genera il codice, sull&apos;altro scegli il dispositivo (o scrivi il suo IP) e inserisci il codice.
              </p>
              {sync.value.pairingCode ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Codice: <strong data-testid="pairing-code" className="font-mono text-lg">{sync.value.pairingCode.code}</strong>
                  </span>
                  <span className="text-muted-foreground">valido fino alle {formatDateTime(sync.value.pairingCode.expiresAt)}</span>
                  <form action={cancelPairingCodeAction}>
                    <Button type="submit" size="sm" variant="ghost">
                      Annulla
                    </Button>
                  </form>
                </div>
              ) : (
                <form action={generatePairingCodeAction}>
                  <Button type="submit" size="sm" variant="secondary">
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
      </Section>

      <Section id="s-backup" title="Backup">
        <p className="text-sm text-muted-foreground">
          Esporta o importa i dati di questo account (watchlist, progresso, notifiche, preferenze) in un file JSON.
        </p>
        <a href="/api/account/export" download className="text-sm underline">
          Esporta JSON
        </a>
        <ImportForm />
      </Section>

      <Section id="s-providers" title="Stato provider">
        {r.ok ? <ProviderTable providers={r.value} /> : <ErrorState detail={r.error} />}
        <form action={runHealthCheckAction}>
          <Button type="submit" variant="secondary" size="sm">
            Esegui health check ora
          </Button>
        </form>
      </Section>
      <Section id="s-cache" title="Cache">
        <p className="text-sm text-muted-foreground">Svuota la cache di AniList, episodi e sorgenti.</p>
        <form action={clearCacheAction}>
          <Button type="submit" variant="destructive" size="sm">
            Svuota cache
          </Button>
        </form>
      </Section>
    </div>
  );
}
