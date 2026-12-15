import { Button } from "@/components/ui/button";
import { ProviderTable } from "@/components/settings/ProviderTable";
import { Section } from "@/components/media/Section";
import { ErrorState } from "@/components/states/StateBlocks";
import { attempt } from "@/server/attempt";
import { listProviderStatus } from "@/server/settings";
import { clearCacheAction, runHealthCheckAction } from "../_actions";

export default async function SettingsPage() {
  const r = await attempt(() => listProviderStatus());
  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold">Impostazioni</h1>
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
