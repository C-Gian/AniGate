import { HistoryTable } from "@/components/history/HistoryTable";
import { getI18n } from "@/i18n/server";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorState } from "@/components/states/StateBlocks";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listHistory } from "@/server/progress";

export default async function HistoryPage() {
  const user = await requireUser();
  const r = await attempt(() => listHistory(user.id));
  const { t } = await getI18n();
  return (
    <div className="space-y-6">
      <PageHeader title={t("nav.history")} description={t("history.description")} />
      {r.ok ? <HistoryTable items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
