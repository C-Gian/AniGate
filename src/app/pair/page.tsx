import Link from "next/link";
import { AuthShell } from "@/components/account/AuthShell";
import { PairForm } from "@/components/settings/PairForm";
import { ErrorState } from "@/components/states/StateBlocks";
import { attempt } from "@/server/attempt";
import { getSyncOverview } from "@/server/sync/overview";

/**
 * Associazione di un dispositivo nuovo, senza account (SPEC §18): sull'altro PC
 * (Impostazioni → "Mostra codice di associazione") si legge il codice e lo si
 * inserisce qui. Poi si entra con l'account creato sull'altro PC.
 */
export default async function PairPage() {
  const sync = await attempt(() => getSyncOverview());
  const steps: React.ReactNode[] = [
    <>Sull&apos;altro PC apri Impostazioni → Sincronizzazione → &quot;Mostra codice di associazione&quot;.</>,
    <>Qui scegli quel PC tra quelli trovati in rete (o scrivi il suo IP) e inserisci il codice.</>,
    <>
      Poi{" "}
      <Link href="/login" className="font-semibold text-brand hover:text-brand-hover">
        entra
      </Link>{" "}
      con il tuo account: watchlist, progresso e notifiche arrivano da soli.
    </>,
  ];
  return (
    <AuthShell wide title="Associa questo dispositivo" description="Collega questo PC a un dispositivo della rete di casa che ha già il tuo account.">
      <ol className="space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-body-sm text-ink-muted">
            <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft font-mono text-caption font-semibold text-brand">
              {i + 1}
            </span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
      <div className="border-t border-line pt-5">
        {sync.ok ? (
          <div className="space-y-4">
            <PairForm discovered={sync.value.discovered} />
            {sync.value.peers.length > 0 && (
              <p className="text-body-sm text-ink-muted">Già associato a: {sync.value.peers.map((p) => p.name).join(", ")}.</p>
            )}
          </div>
        ) : (
          <ErrorState detail={sync.error} />
        )}
      </div>
    </AuthShell>
  );
}
