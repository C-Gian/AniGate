import { CheckCheck } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { NotificationList } from "@/components/notifications/NotificationList";
import { ErrorState } from "@/components/states/StateBlocks";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listNotifications } from "@/server/notifications";
import { staleSince } from "@/server/totally/read-cache";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";
import { markAllNotificationsSeenAction } from "../_actions";

export default async function NotificationsPage() {
  const user = await requireUser();
  const r = await attempt(() => listNotifications(user));
  const stale = staleSince();
  const hasUnseen = r.ok && r.value.some((n) => !n.seen);
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={t("bell.label")}
        description={t("notifications.description")}
        actions={
          hasUnseen && (
            <form action={markAllNotificationsSeenAction}>
              <Button type="submit" variant="soft">
                <CheckCheck aria-hidden /> {t("bell.markAll")}
              </Button>
            </form>
          )
        }
      />
      {stale && <TotallyStaleNotice at={stale} />}
      {r.ok ? <NotificationList items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
