import { CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { NotificationList } from "@/components/notifications/NotificationList";
import { ErrorState } from "@/components/states/StateBlocks";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { listNotifications } from "@/server/notifications";
import { markAllNotificationsSeenAction } from "../_actions";

export default async function NotificationsPage() {
  const user = await requireUser();
  const r = await attempt(() => listNotifications(user.id));
  const hasUnseen = r.ok && r.value.some((n) => !n.seen);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Notifiche"
        description="Controllo nuove uscite ogni ora per gli anime delle liste con le notifiche attive (opzione di ogni lista nel profilo)."
        actions={
          hasUnseen && (
            <form action={markAllNotificationsSeenAction}>
              <Button type="submit" variant="soft">
                <CheckCheck aria-hidden /> Segna tutte come lette
              </Button>
            </form>
          )
        }
      />
      {r.ok ? <NotificationList items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
