import { Pencil } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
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

/** Colori di stato del design (task 007), sempre accompagnati dal nome nella legenda. */
const BAR_CLASS: Record<WatchlistState, string> = {
  watching: "bg-brand",
  completed: "bg-success",
  planning: "bg-info",
  dropped: "bg-danger",
};
/** Ordine dei contatori e della barra come nel task: Watching, Completed, Planned, Dropped. */
const ORDER: WatchlistState[] = ["watching", "completed", "planning", "dropped"];

/** Profilo (task 006, aspetto task 007): intestazione in scheda con i contatori, contatori, distribuzione, watchlist a schede, activity calendar. */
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
    <div className="space-y-10">
      <header className="relative overflow-hidden rounded-xl border border-line bg-surface-100 p-6 sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-brand/15 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <UserAvatar userId={user.id} name={displayName} size={96} />
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-display-lg" data-testid="profile-name">
              {displayName}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 text-body text-ink-muted">
              <span>@{user.username}</span>
              {account && (
                <>
                  <span aria-hidden className="text-ink-subtle">·</span>
                  <span>Iscritto il {formatDate(account.createdAt.slice(0, 10))}</span>
                </>
              )}
            </p>
          </div>
          <Button asChild variant="soft">
            <Link href="/profile/edit">
              <Pencil aria-hidden /> Modifica profilo
            </Link>
          </Button>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5" aria-label="Contatori">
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
            <dt className="text-overline text-ink-subtle uppercase">Episodi visti</dt>
            <dd className="mt-1 text-stat text-brand tabular-nums" data-testid="count-episodes">
              {watched}
            </dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="p-dist" className="space-y-3">
        <h2 id="p-dist" className="text-title-md">
          Distribuzione
        </h2>
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-surface-200" role="img" aria-label={ORDER.map((s) => `${WATCHLIST_LABELS[s]} ${counts[s]}`).join(", ")} data-testid="distribution">
          {total > 0 && ORDER.map((s) => (counts[s] > 0 ? <div key={s} className={BAR_CLASS[s]} style={{ width: `${(counts[s] / total) * 100}%` }} /> : null))}
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm" aria-label="Legenda">
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-2 font-semibold">
              <span className={cn("size-2.5 rounded-full", BAR_CLASS[s])} aria-hidden />
              {WATCHLIST_LABELS[s]} <span className="font-mono">{counts[s]}</span>
              {total > 0 && <span className="font-normal text-ink-subtle">({Math.round((counts[s] / total) * 100)}%)</span>}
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
