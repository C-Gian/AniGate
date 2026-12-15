import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { removePeerAction } from "@/app/_actions/sync";
import { formatDateTime } from "@/lib/labels";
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
export function PeerTable({ peers }: { peers: PeerView[] }) {
  if (peers.length === 0) return <EmptyState text="Nessun dispositivo associato." />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Dispositivo</TableHead>
          <TableHead>Indirizzo</TableHead>
          <TableHead>Ultimo sync</TableHead>
          <TableHead>Stato</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {peers.map((p) => (
          <TableRow key={p.deviceId} data-testid="peer-row">
            <TableCell>{p.name}</TableCell>
            <TableCell className="font-mono text-xs">{p.address}</TableCell>
            <TableCell data-testid="peer-last-sync">{p.lastSyncAt ? formatDateTime(p.lastSyncAt) : "mai"}</TableCell>
            <TableCell className="max-w-xs text-xs">
              {p.syncing ? "sincronizzazione in corso…" : p.lastError ? <span className="text-destructive">{p.lastError}</span> : p.lastSyncAt ? "OK" : "in attesa"}
            </TableCell>
            <TableCell>
              <form action={removePeerAction}>
                <input type="hidden" name="deviceId" value={p.deviceId} />
                <Button type="submit" variant="ghost" size="sm">
                  Rimuovi
                </Button>
              </form>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
