import Link from "next/link";
import { ActivityCalendar } from "@/components/profile/ActivityCalendar";
import { ProfileWatchlist } from "@/components/profile/ProfileWatchlist";
import { UserAvatar } from "@/components/profile/UserAvatar";
import { Section } from "@/components/media/Section";
import { ErrorState } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/labels";
import { requireUser } from "@/server/account/current";
import { getDisplayName } from "@/server/account/profile";
import { getAccountInfo } from "@/server/account/users";
import { attempt } from "@/server/attempt";
import { getPreferences } from "@/server/preferences";
import { activityCalendar, countWatchedEpisodes } from "@/server/progress";
import { countByState, listWatchlist, NOTIFY_PREFERENCE, WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/server/watchlist";

/** Colori della barra di distribuzione (neutri, distinguibili anche in scala di grigi). */
const BAR_CLASS: Record<WatchlistState, string> = {
  watching: "bg-primary",
  completed: "bg-primary/70",
  planning: "bg-primary/45",
  dropped: "bg-primary/20",
};
/** Ordine dei contatori e della barra come nel task: Watching, Completed, Planned, Dropped. */
const ORDER: WatchlistState[] = ["watching", "completed", "planning", "dropped"];

/** Profilo (task 006): intestazione, contatori, distribuzione, watchlist a schede, activity calendar. */
export default async function ProfilePage() {
  const user = await requireUser();
  const account = getAccountInfo(user.id);
  const displayName = getDisplayName(user.id, user.username);
  const r = await attempt(() => listWatchlist(user.id));
  const entries = r.ok ? r.value : [];
  const counts = countByState(entries);
  const watched = countWatchedEpisodes(user.id);
  const prefs = getPreferences(user.id);
  const notify = Object.fromEntries(WATCHLIST_STATES.map((s) => [s, prefs[NOTIFY_PREFERENCE[s]]])) as Record<WatchlistState, boolean>;
  const total = entries.length;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center gap-4">
        <UserAvatar userId={user.id} name={displayName} size={80} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold" data-testid="profile-name">
            {displayName}
          </h1>
          <p className="text-sm text-muted-foreground">@{user.username}</p>
          {account && <p className="text-sm text-muted-foreground">Iscritto il {formatDate(account.createdAt.slice(0, 10))}</p>}
        </div>
        <Button asChild variant="secondary">
          <Link href="/profile/edit">Modifica profilo</Link>
        </Button>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Contatori">
        {ORDER.map((s) => (
          <div key={s} className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{WATCHLIST_LABELS[s]}</dt>
            <dd className="text-xl font-semibold tabular-nums" data-testid={`count-${s}`}>
              {counts[s]}
            </dd>
          </div>
        ))}
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">Episodi visti</dt>
          <dd className="text-xl font-semibold tabular-nums" data-testid="count-episodes">
            {watched}
          </dd>
        </div>
      </dl>

      <section aria-labelledby="p-dist" className="space-y-2">
        <h2 id="p-dist" className="text-base font-semibold">
          Distribuzione
        </h2>
        <div className="flex h-3 w-full overflow-hidden rounded bg-muted" role="img" aria-label={ORDER.map((s) => `${WATCHLIST_LABELS[s]} ${counts[s]}`).join(", ")} data-testid="distribution">
          {total > 0 && ORDER.map((s) => (counts[s] > 0 ? <div key={s} className={BAR_CLASS[s]} style={{ width: `${(counts[s] / total) * 100}%` }} /> : null))}
        </div>
        <ul className="flex flex-wrap gap-4 text-sm" aria-label="Legenda">
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className={`size-3 rounded-sm ${BAR_CLASS[s]}`} aria-hidden />
              {WATCHLIST_LABELS[s]} {counts[s]}
              {total > 0 && <span className="text-muted-foreground">({Math.round((counts[s] / total) * 100)}%)</span>}
            </li>
          ))}
        </ul>
      </section>

      <Section id="p-list" title="Watchlist">
        {r.ok ? <ProfileWatchlist entries={entries} notify={notify} /> : <ErrorState detail={r.error} />}
      </Section>

      <Section id="p-activity" title="Attività">
        <ActivityCalendar activity={activityCalendar(user.id)} />
      </Section>
    </div>
  );
}
