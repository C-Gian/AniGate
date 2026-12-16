import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/labels";

export type ProviderView = {
  name: string;
  configured: boolean;
  enabled: boolean;
  health: "ok" | "fail" | "unknown" | "never";
  consecutiveFailures: number;
  latencyMs: number | null;
  lastCheckedAt: string | null;
};

const HEALTH_LABELS: Record<ProviderView["health"], string> = {
  ok: "OK",
  fail: "Errore",
  unknown: "Sconosciuto",
  never: "Mai controllato",
};

export function ProviderTable({ providers }: { providers: ProviderView[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Provider</TableHead>
            <TableHead>Configurato</TableHead>
            <TableHead>Attivo</TableHead>
            <TableHead>Stato</TableHead>
            <TableHead>Fallimenti</TableHead>
            <TableHead>Latenza</TableHead>
            <TableHead>Ultimo controllo</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {providers.map((p) => (
            <TableRow key={p.name} data-testid="provider-row">
              <TableCell className="font-mono font-semibold text-ink">{p.name}</TableCell>
              <TableCell>{p.configured ? "Sì" : "No"}</TableCell>
              <TableCell>{p.configured ? (p.enabled ? "Sì" : "No (disattivato)") : "—"}</TableCell>
              <TableCell>
                <Badge variant={p.health === "fail" ? "danger" : p.health === "ok" ? "live" : "outline"}>{HEALTH_LABELS[p.health]}</Badge>
              </TableCell>
              <TableCell className="font-mono">{p.consecutiveFailures}</TableCell>
              <TableCell className="font-mono">{p.latencyMs !== null ? `${p.latencyMs} ms` : "—"}</TableCell>
              <TableCell className="font-mono text-ink-muted">{p.lastCheckedAt ? formatDateTime(p.lastCheckedAt) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
