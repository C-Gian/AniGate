import { MonitorSmartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { removePeerAction } from "@/app/_actions/sync";
import { getI18n } from "@/i18n/server";
import { EmptyState } from "../states/StateBlocks";

export type PeerView = {
  deviceId: string;
  name: string;
  address: string;
  pairedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  syncing: boolean;
};

/** Dispositivi associati con ultimo sync ed eventuale errore. */
export async function PeerTable({ peers }: { peers: PeerView[] }) {
  const { t, f } = await getI18n();
  if (peers.length === 0) return <EmptyState icon={MonitorSmartphone} text={t("peers.empty")} />;
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("peers.device")}</TableHead>
            <TableHead>{t("peers.address")}</TableHead>
            <TableHead>{t("peers.lastSync")}</TableHead>
            <TableHead>{t("table.state")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {peers.map((p) => (
            <TableRow key={p.deviceId} data-testid="peer-row">
              <TableCell className="font-semibold text-ink">{p.name}</TableCell>
              <TableCell className="font-mono text-caption text-ink-muted">{p.address}</TableCell>
              <TableCell data-testid="peer-last-sync" className="font-mono text-caption text-ink-muted">{p.lastSyncAt ? f.dateTime(p.lastSyncAt) : t("peers.never")}</TableCell>
              <TableCell className="max-w-xs text-caption">
                {p.syncing ? (
                  <span className="text-info">{t("peers.syncing")}</span>
                ) : p.lastError ? (
                  <span className="text-danger">{p.lastError}</span>
                ) : p.lastSyncAt ? (
                  <Badge variant="live">OK</Badge>
                ) : (
                  <span className="text-ink-subtle">{t("peers.waiting")}</span>
                )}
              </TableCell>
              <TableCell>
                <form action={removePeerAction}>
                  <input type="hidden" name="deviceId" value={p.deviceId} />
                  <Button type="submit" variant="ghost" size="sm" className="text-danger hover:text-danger">
                    {t("common.remove")}
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
