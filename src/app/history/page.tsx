import { HistoryTable } from "@/components/history/HistoryTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorState } from "@/components/states/StateBlocks";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listHistory } from "@/server/progress";

export default async function HistoryPage() {
  const user = await requireUser();
  const r = await attempt(() => listHistory(user.id));
  return (
    <div className="space-y-6">
      <PageHeader title="Cronologia" description="Gli episodi che hai aperto, dal più recente, con il punto in cui eri arrivato." />
      {r.ok ? <HistoryTable items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
