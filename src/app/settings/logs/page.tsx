import Link from "next/link";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { ClearLogButton, CopyLogButton } from "@/components/settings/LogButtons";
import { EmptyState } from "@/components/states/StateBlocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/server/account/current";
import { listAppLog, LOG_AREAS, LOG_LEVELS, LOG_PAGE_SIZE } from "@/server/log";

const Query = z.object({
  level: z.enum(LOG_LEVELS).optional().catch(undefined),
  area: z.enum(LOG_AREAS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(20).default(1).catch(1),
});

export default async function LogsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const filters = Query.parse(await searchParams);
  const rows = listAppLog(filters);
  const entries = rows.slice(0, LOG_PAGE_SIZE);
  const { t } = await getI18n();
  const pageHref = (page: number) => {
    const query = new URLSearchParams({ page: String(page) });
    if (filters.level) query.set("level", filters.level);
    if (filters.area) query.set("area", filters.area);
    return `/settings/logs?${query}`;
  };
  const copy = entries.map(({ at, level, source, area, message, detail, count }) =>
    `${at} [${level}] [${source}/${area}] ${message}${count > 1 ? ` (×${count})` : ""}${detail ? ` ${detail}` : ""}`,
  ).join("\n");

  return (
    <div className="space-y-5">
      <PageHeader title={t("logs.title")} />
      <Link href="/settings" className="text-body-sm font-semibold text-brand hover:underline">{t("nav.settings")}</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex flex-wrap items-end gap-2" method="get">
          <label className="grid gap-1 text-caption text-ink-muted">
            {t("logs.level")}
            <NativeSelect name="level" defaultValue={filters.level ?? ""}>
              <option value="">{t("logs.all")}</option>
              {LOG_LEVELS.map((level) => <option key={level}>{level}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-caption text-ink-muted">
            {t("logs.area")}
            <NativeSelect name="area" defaultValue={filters.area ?? ""}>
              <option value="">{t("logs.all")}</option>
              {LOG_AREAS.map((area) => <option key={area}>{area}</option>)}
            </NativeSelect>
          </label>
          <Button type="submit" variant="soft">{t("logs.filter")}</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <CopyLogButton key={`${entries[0]?.at}-${filters.page}-${filters.level}-${filters.area}`} text={copy} />
          <ClearLogButton />
        </div>
      </div>
      {entries.length === 0 ? <EmptyState text={t("logs.empty")} /> : (
        <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface-100" data-testid="log-entries">
          {entries.map((entry) => (
            <li key={entry.id}>
              <details className="px-3 py-2.5 sm:px-4">
                <summary className="cursor-pointer rounded-sm text-body-sm">
                  <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
                    <time dateTime={entry.at} className="font-mono text-caption text-ink-muted">{entry.at}</time>
                    <Badge variant={entry.level === "error" ? "danger" : "outline"}>{entry.level}</Badge>
                    <span className="text-caption text-ink-muted">{entry.area}</span>
                    <span className="font-semibold">{entry.message}</span>
                    {entry.count > 1 && <span className="text-caption text-ink-muted">×{entry.count}</span>}
                  </span>
                </summary>
                <pre className="mt-2 overflow-auto rounded-md bg-surface-200 p-3 text-caption whitespace-pre-wrap [overflow-wrap:anywhere]">{[entry.source, entry.detail].filter(Boolean).join("\n")}</pre>
              </details>
            </li>
          ))}
        </ol>
      )}
      <div className="flex gap-2">
        {filters.page > 1 && <Button asChild size="sm" variant="soft"><Link href={pageHref(filters.page - 1)}>{t("player.previous")}</Link></Button>}
        {rows.length > LOG_PAGE_SIZE && <Button asChild size="sm" variant="soft"><Link href={pageHref(filters.page + 1)}>{t("player.next")}</Link></Button>}
      </div>
    </div>
  );
}
