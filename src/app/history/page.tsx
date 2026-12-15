import { HistoryTable } from "@/components/history/HistoryTable";
import { ErrorState } from "@/components/states/StateBlocks";
import { attempt } from "@/server/attempt";
import { listHistory } from "@/server/progress";

export default async function HistoryPage() {
  const r = await attempt(() => listHistory());
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Cronologia</h1>
      {r.ok ? <HistoryTable items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
