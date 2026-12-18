import { notFound, redirect } from "next/navigation";
import { StatusPanel } from "@/components/StatusPanel";
import { getI18n } from "@/i18n/server";
import { animeHref } from "@/lib/links";
import { WATCHLIST_LABEL_KEYS } from "@/lib/watchlist-states";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { EXTERNAL_ID, reverseAnilist } from "@/server/totally/mapping";
import { libraryEntryInfo } from "@/server/watchlist";

type Props = { params: Promise<{ externalId: string }> };

/**
 * Link di una riga della Watchlist non ancora collegata ad AniList (task 014):
 * risolve al momento (cache prima, poi AniZip) e reindirizza alla scheda;
 * altrimenti "Titolo non trovato su AniList" con titolo e stato della voce.
 */
export default async function OpenTotallyTitle({ params }: Props) {
  const user = await requireUser();
  const externalId = decodeURIComponent((await params).externalId);
  if (!EXTERNAL_ID.test(externalId)) notFound();
  const r = await attempt(() => reverseAnilist(externalId));
  if (r.ok && r.value) redirect(animeHref(r.value));
  const { t } = await getI18n();
  if (!r.ok) return <StatusPanel title={t("totally.notFoundTitle")} message={r.error} />;
  const info = await attempt(() => libraryEntryInfo(user, externalId));
  const message =
    info.ok && info.value
      ? t("totally.notFoundText", { title: info.value.title, state: t(WATCHLIST_LABEL_KEYS[info.value.state]) })
      : info.ok
        ? t("totally.notInLibrary")
        : info.error;
  return <StatusPanel title={t("totally.notFoundTitle")} message={message} />;
}
