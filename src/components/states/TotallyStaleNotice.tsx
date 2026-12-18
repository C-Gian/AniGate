import { CloudOff } from "lucide-react";
import { getI18n } from "@/i18n/server";

/**
 * Task 013, blocco G: To:Tally non raggiungibile in lettura, la pagina mostra
 * l'ultima lettura riuscita e lo dice ("To:Tally non raggiungibile, dati di HH:MM").
 */
export async function TotallyStaleNotice({ at }: { at: string }) {
  const { t, f } = await getI18n();
  return (
    <p role="status" data-testid="totally-stale" className="flex items-center gap-2 rounded-md border border-line bg-surface-100 px-3 py-2 text-body-sm text-ink-muted">
      <CloudOff aria-hidden className="size-4 shrink-0 text-ink-subtle" />
      {t("totally.stale", { time: f.time(new Date(at)) })}
    </p>
  );
}
