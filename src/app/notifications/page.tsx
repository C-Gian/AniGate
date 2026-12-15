import { Button } from "@/components/ui/button";
import { NotificationList } from "@/components/notifications/NotificationList";
import { ErrorState } from "@/components/states/StateBlocks";
import { attempt } from "@/server/attempt";
import { listNotifications } from "@/server/notifications";
import { markAllNotificationsSeenAction } from "../_actions";

export default async function NotificationsPage() {
  const r = await attempt(() => listNotifications());
  const hasUnseen = r.ok && r.value.some((n) => !n.seen);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Notifiche</h1>
        {hasUnseen && (
          <form action={markAllNotificationsSeenAction}>
            <Button type="submit" variant="secondary" size="sm">
              Segna tutte come lette
            </Button>
          </form>
        )}
      </div>
      <p className="text-sm text-muted-foreground">Controllo nuove uscite ogni ora per gli anime in watchlist.</p>
      {r.ok ? <NotificationList items={r.value} /> : <ErrorState detail={r.error} />}
    </div>
  );
}
