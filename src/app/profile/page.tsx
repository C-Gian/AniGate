import { cn } from "@/lib/utils";
import { ActivityCalendar } from "@/components/profile/ActivityCalendar";
import { ProfileWatchlist } from "@/components/profile/ProfileWatchlist";
import { ProfileIdentity } from "@/components/profile/ProfileIdentity";
import { Section } from "@/components/media/Section";
import { ErrorState } from "@/components/states/StateBlocks";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/server/account/current";
import { getProfileInfo } from "@/server/account/profile";
import { attempt } from "@/server/attempt";
import { activityCalendar, countWatchedEpisodes } from "@/server/progress";
import { staleSince } from "@/server/totally/read-cache";
import { countByState, listWatchlist, WATCHLIST_LABELS, type WatchlistState } from "@/server/watchlist";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";

/** Colori di stato del design (task 007), sempre accompagnati dal nome nella legenda. */
const BAR_CLASS: Record<WatchlistState, string> = {
  watching: "bg-brand",
  completed: "bg-success",
  planning: "bg-info",
  dropped: "bg-danger",
};
/** Ordine dei contatori e della barra come nel task: Watching, Completed, Planned, Dropped. */
const ORDER: WatchlistState[] = ["watching", "completed", "planning", "dropped"];

/**
 * Profilo (task 006, aspetto task 007): intestazione in scheda con i
 * contatori, distribuzione, watchlist a schede, activity calendar. Task 009:
 * è anche la pagina di modifica: nick e avatar si cambiano sul posto
 * (la password è nelle Impostazioni). Task 013: dati da To:Tally (nick =
 * nome visualizzato dell'account, la password si cambia dall'app To:Tally).
 */
export default async function ProfilePage() {
  const user = await requireUser();
  const profile = await attempt(() => getProfileInfo(user));
  const displayName = profile.ok ? profile.value.displayName : user.displayName;
  const joinedAt = profile.ok ? profile.value.joinedAt : null;
  const r = await attempt(() => listWatchlist(user));
  const entries = r.ok ? r.value : [];
  const counts = countByState(entries);
  const watched = await attempt(() => countWatchedEpisodes(user));
  const activity = await attempt(() => activityCalendar(user));
  const stale = staleSince();
  const total = entries.length;
  const { t, f } = await getI18n();

  return (
    <div className="space-y-10">
      {stale && <TotallyStaleNotice at={stale} />}
      <header className="relative overflow-hidden rounded-xl border border-line bg-surface-100 p-6 sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-brand/15 blur-3xl" />
        <ProfileIdentity userId={user.id} name={displayName}>
          <p className="flex flex-wrap items-center gap-x-2 text-body text-ink-muted">
            <span>{user.email}</span>
            {joinedAt && (
              <>
                <span aria-hidden className="text-ink-subtle">·</span>
                <span>{t("profile.joined", { date: f.date(joinedAt.slice(0, 10)) })}</span>
              </>
            )}
          </p>
        </ProfileIdentity>
        <dl className="relative mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5" aria-label={t("profile.counters")}>
          {ORDER.map((s) => (
            <div key={s} className="bg-surface-100 px-4 py-3.5">
              <dt className="flex items-center gap-1.5 text-overline text-ink-subtle uppercase">
                <span aria-hidden className={cn("size-2 rounded-full", BAR_CLASS[s])} />
                {WATCHLIST_LABELS[s]}
              </dt>
              <dd className="mt-1 text-stat tabular-nums" data-testid={`count-${s}`}>
                {counts[s]}
              </dd>
            </div>
          ))}
          <div className="col-span-2 bg-surface-100 px-4 py-3.5 sm:col-span-1">
            <dt className="text-overline text-ink-subtle uppercase">{t("profile.watched")}</dt>
            <dd className="mt-1 text-stat text-brand tabular-nums" data-testid="count-episodes">
              {watched.ok ? watched.value : "—"}
            </dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="p-dist" className="space-y-3">
        <h2 id="p-dist" className="text-title-md">
          {t("profile.distribution")}
        </h2>
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-surface-200" role="img" aria-label={ORDER.map((s) => `${WATCHLIST_LABELS[s]} ${counts[s]}`).join(", ")} data-testid="distribution">
          {total > 0 && ORDER.map((s) => (counts[s] > 0 ? <div key={s} className={BAR_CLASS[s]} style={{ width: `${(counts[s] / total) * 100}%` }} /> : null))}
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm" aria-label={t("profile.legend")}>
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-2 font-semibold">
              <span className={cn("size-2.5 rounded-full", BAR_CLASS[s])} aria-hidden />
              {WATCHLIST_LABELS[s]} <span>{counts[s]}</span>
              {total > 0 && <span className="font-normal text-ink-subtle">({Math.round((counts[s] / total) * 100)}%)</span>}
            </li>
          ))}
        </ul>
      </section>

      <Section id="p-list" title={t("nav.watchlist")}>
        {r.ok ? <ProfileWatchlist entries={entries} /> : <ErrorState detail={r.error} />}
      </Section>

      <Section id="p-activity" title={t("profile.activity")}>
        {activity.ok ? <ActivityCalendar activity={activity.value} /> : <ErrorState detail={activity.error} />}
      </Section>
    </div>
  );
}
