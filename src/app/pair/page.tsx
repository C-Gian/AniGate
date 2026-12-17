import Link from "next/link";
import { AuthShell } from "@/components/account/AuthShell";
import { PairForm } from "@/components/settings/PairForm";
import { ErrorState } from "@/components/states/StateBlocks";
import { getI18n } from "@/i18n/server";
import { attempt } from "@/server/attempt";
import { getSyncOverview } from "@/server/sync/overview";

/**
 * Associazione di un dispositivo nuovo, senza account (SPEC §18): sull'altro PC
 * (Impostazioni → "Mostra codice di associazione") si legge il codice e lo si
 * inserisce qui. Poi si entra con l'account creato sull'altro PC.
 */
export default async function PairPage() {
  const sync = await attempt(() => getSyncOverview());
  const { t } = await getI18n();
  const steps: React.ReactNode[] = [
    <>{t("pairPage.step1")}</>,
    <>{t("pairPage.step2")}</>,
    <>
      {t("pairPage.step3Before")}{" "}
      <Link href="/login" className="font-semibold text-brand hover:text-brand-hover">
        {t("pairPage.step3Link")}
      </Link>{" "}
      {t("pairPage.step3After")}
    </>,
  ];
  return (
    <AuthShell wide title={t("pairPage.title")} description={t("pairPage.description")}>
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
              <p className="text-body-sm text-ink-muted">{t("pairPage.already", { names: sync.value.peers.map((p) => p.name).join(", ") })}</p>
            )}
          </div>
        ) : (
          <ErrorState detail={sync.error} />
        )}
      </div>
    </AuthShell>
  );
}
