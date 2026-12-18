import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, ErrorState } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getI18n } from "@/i18n/server";
import type { MessageKey } from "@/i18n";
import { animeHref } from "@/lib/links";
import { requireUser } from "@/server/account/current";
import { callerOf } from "@/server/account/sessions";
import { attempt } from "@/server/attempt";
import { getMediaByAnilistId } from "@/server/media";
import { getMapping, type MappedEpisode, type Mapping, type MappingStatus } from "@/server/totally/mapping";
import { listWatchlist } from "@/server/watchlist";
import { recalcMappingAction } from "../../_actions";

export const metadata = { title: "To:Tally" };

const DOT: Record<MappingStatus, string> = { green: "bg-success", yellow: "bg-warning", red: "bg-danger" };
const STATUS_LABEL: Record<MappingStatus, MessageKey> = { green: "mapping.green", yellow: "mapping.yellow", red: "mapping.red" };

type Range = { from: number; to: number; season: number; epFrom: number; epTo: number };

/** Episodi consecutivi (AniList +1 e TMDB +1 nella stessa stagione) in un solo intervallo. */
function ranges(episodes: MappedEpisode[]): Range[] {
  const out: Range[] = [];
  for (const e of [...episodes].sort((a, b) => a.anilist - b.anilist)) {
    const last = out.at(-1);
    if (last && e.anilist === last.to + 1 && e.season === last.season && e.episode === last.epTo + 1) {
      last.to = e.anilist;
      last.epTo = e.episode;
    } else out.push({ from: e.anilist, to: e.anilist, season: e.season, epFrom: e.episode, epTo: e.episode });
  }
  return out;
}

/**
 * "Controlla traduzione" (task 013, blocco H): per ogni titolo della
 * watchlist, come si traduce su To:Tally. Solo lettura: il
 * pulsante "Ricalcola" rifà la traduzione, non scrive su To:Tally.
 */
export default async function TotallyMappingPage() {
  const user = await requireUser();
  const { t } = await getI18n();
  const list = await attempt(() => listWatchlist(user));
  const ids = list.ok ? list.value.map((e) => e.anilistId) : [];
  const caller = callerOf(user);
  const rows: { anilistId: number; title: string; mapping: Mapping | null; error: string | null }[] = [];
  for (const anilistId of ids) {
    const r = await attempt(() => getMapping(caller, anilistId));
    rows.push({ anilistId, title: getMediaByAnilistId(anilistId)?.title ?? `#${anilistId}`, mapping: r.ok ? r.value : null, error: r.ok ? null : r.error });
  }
  const error = list.ok ? null : list.error;

  return (
    <div className="space-y-6">
      <PageHeader title={t("mapping.title")} description={t("mapping.description")} />
      {error && <ErrorState detail={error} />}
      {rows.length === 0 ? (
        !error && <EmptyState text={t("mapping.empty")} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface-100">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.title")}</TableHead>
                <TableHead>{t("mapping.anilist")}</TableHead>
                <TableHead>{t("mapping.tmdb")}</TableHead>
                <TableHead>{t("mapping.ranges")}</TableHead>
                <TableHead>{t("mapping.state")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ anilistId, title, mapping, error: rowError }) => (
                <TableRow key={anilistId} data-testid="mapping-row">
                  <TableCell>
                    <Link href={animeHref(anilistId)} className="font-semibold text-ink transition-colors hover:text-brand">
                      {title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-ink-muted tabular-nums">{anilistId}</TableCell>
                  <TableCell className="text-ink-muted">{mapping?.externalId ?? "—"}</TableCell>
                  <TableCell className="text-body-sm text-ink-muted">
                    {mapping &&
                      ranges(mapping.episodes).map((r) => (
                        <span key={r.from} className="block">
                          {r.from === r.to ? t("mapping.rangeOne", { from: r.from, season: r.season, epFrom: r.epFrom }) : t("mapping.range", r)}
                        </span>
                      ))}
                    {mapping && mapping.unmatched.length > 0 && <span className="block text-warning">{t("mapping.unmatched", { list: mapping.unmatched.join(", ") })}</span>}
                  </TableCell>
                  <TableCell className="text-body-sm">
                    {mapping ? (
                      <>
                        <span className="flex items-center gap-2 font-semibold text-ink">
                          <span aria-hidden className={`size-2 rounded-full ${DOT[mapping.status]}`} />
                          {t(STATUS_LABEL[mapping.status])}
                        </span>
                        <span className="mt-0.5 block text-caption text-ink-subtle">{t(`mapping.reason.${mapping.reason}`)}</span>
                      </>
                    ) : (
                      <span className="text-danger">{rowError}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <form action={recalcMappingAction}>
                      <input type="hidden" name="anilistId" value={anilistId} />
                      <Button type="submit" variant="ghost" size="icon" aria-label={`${t("mapping.recalc")} (${title})`} title={t("mapping.recalc")}>
                        <RefreshCw aria-hidden />
                      </Button>
                    </form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
