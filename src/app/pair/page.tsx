import Link from "next/link";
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
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold">Associa questo dispositivo</h1>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Sull&apos;altro PC apri Impostazioni → Sincronizzazione → &quot;Mostra codice di associazione&quot;.</li>
        <li>Qui scegli quel PC tra quelli trovati in rete (o scrivi il suo IP) e inserisci il codice.</li>
        <li>
          Poi <Link href="/login" className="underline">entra</Link> con il tuo account: watchlist, progresso e notifiche arrivano da soli.
        </li>
      </ol>
      {sync.ok ? (
        <>
          <PairForm discovered={sync.value.discovered} />
          {sync.value.peers.length > 0 && (
            <p className="text-sm">Già associato a: {sync.value.peers.map((p) => p.name).join(", ")}.</p>
          )}
        </>
      ) : (
        <ErrorState detail={sync.error} />
      )}
    </div>
  );
}
