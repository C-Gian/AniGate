import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";

export type ProviderView = {
  name: string;
  configured: boolean;
  enabled: boolean;
  health: "ok" | "fail" | "unknown" | "never";
  consecutiveFailures: number;
  latencyMs: number | null;
  lastCheckedAt: string | null;
};

export async function ProviderTable({ providers }: { providers: ProviderView[] }) {
  const { t, f } = await getI18n();
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("providers.provider")}</TableHead>
            <TableHead>{t("providers.configured")}</TableHead>
            <TableHead>{t("providers.enabled")}</TableHead>
            <TableHead>{t("table.state")}</TableHead>
            <TableHead>{t("providers.failures")}</TableHead>
            <TableHead>{t("providers.latency")}</TableHead>
            <TableHead>{t("providers.lastCheck")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {providers.map((p) => (
            <TableRow key={p.name} data-testid="provider-row">
              <TableCell className="font-mono font-semibold text-ink">{p.name}</TableCell>
              <TableCell>{p.configured ? t("common.yes") : t("common.no")}</TableCell>
              <TableCell>{p.configured ? (p.enabled ? t("common.yes") : t("providers.disabled")) : "—"}</TableCell>
              <TableCell>
                <Badge variant={p.health === "fail" ? "danger" : p.health === "ok" ? "live" : "outline"}>{t(`providers.health.${p.health}`)}</Badge>
              </TableCell>
              <TableCell className="font-mono">{p.consecutiveFailures}</TableCell>
              <TableCell className="font-mono">{p.latencyMs !== null ? `${p.latencyMs} ms` : "—"}</TableCell>
              <TableCell className="font-mono text-ink-muted">{p.lastCheckedAt ? f.dateTime(p.lastCheckedAt) : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
