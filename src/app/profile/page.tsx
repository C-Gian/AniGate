import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ActivityCalendar } from "@/components/profile/ActivityCalendar";
import { ProfileIdentity } from "@/components/profile/ProfileIdentity";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/media/Section";
import { ErrorState } from "@/components/states/StateBlocks";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/server/account/current";
import { getProfileInfo } from "@/server/account/profile";
import { attempt } from "@/server/attempt";
import { WATCHLIST_LABEL_KEYS, WATCHLIST_STATES } from "@/lib/watchlist-states";
import { activityCalendar } from "@/server/progress";
import { staleSince } from "@/server/totally/read-cache";
import { stateSummary, type WatchlistState } from "@/server/watchlist";
import { TotallyStaleNotice } from "@/components/states/TotallyStaleNotice";

/** Colori di stato del design (task 007), sempre accompagnati dal nome nella legenda. */
const BAR_CLASS: Record<WatchlistState, string> = {
  watching: "bg-brand",
  planning: "bg-info",
  completed: "bg-success",
  onhold: "bg-warning",
  dropped: "bg-danger",
};
/** Ordine dei contatori e della barra: le 5 liste di To:Tally (task 014). */
const ORDER = WATCHLIST_STATES;

/**
 * Profilo (task 006, aspetto task 007): intestazione in scheda con i
 * contatori, distribuzione, watchlist a schede, activity calendar. Task 009:
 * è anche la pagina di modifica: nick e avatar si cambiano sul posto
 * (la password è nelle Impostazioni). Task 013: dati da To:Tally (nick =
 * nome visualizzato dell'account, la password si cambia dall'app To:Tally).
 * Task 014: solo il riepilogo per stato (5 conteggi letti da `totalCount`,
 * più la extra-watchlist), nessuna lista di titoli: "Apri la watchlist".
 */
export default async function ProfilePage() {
  const user = await requireUser();
  const profile = await attempt(() => getProfileInfo(user));
  const displayName = profile.ok ? profile.value.displayName : user.displayName;
  const joinedAt = profile.ok ? profile.value.joinedAt : null;
  const r = await attempt(() => stateSummary(user));
  const counts = Object.fromEntries(ORDER.map((s) => [s, r.ok ? r.value.library[s] + r.value.extra[s] : 0])) as Record<WatchlistState, number>;
  const extraTotal = r.ok ? ORDER.reduce((n, s) => n + r.value.extra[s], 0) : 0;
  const activity = await attempt(() => activityCalendar(user));
  const stale = staleSince();
  const total = ORDER.reduce((n, s) => n + counts[s], 0);
  const { t, f } = await getI18n();
  const label = (s: WatchlistState) => t(WATCHLIST_LABEL_KEYS[s]);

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
                {label(s)}
              </dt>
              <dd className="mt-1 text-stat tabular-nums" data-testid={`count-${s}`}>
                {r.ok ? counts[s] : "—"}
              </dd>
            </div>
          ))}
        </dl>
        {!r.ok && <ErrorState detail={r.error} className="relative mt-4" />}
      </header>

      <section aria-labelledby="p-dist" className="space-y-3">
        <h2 id="p-dist" className="text-title-md">
          {t("profile.distribution")}
        </h2>
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-surface-200" role="img" aria-label={ORDER.map((s) => `${label(s)} ${counts[s]}`).join(", ")} data-testid="distribution">
          {total > 0 && ORDER.map((s) => (counts[s] > 0 ? <div key={s} className={BAR_CLASS[s]} style={{ width: `${(counts[s] / total) * 100}%` }} /> : null))}
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm" aria-label={t("profile.legend")}>
          {ORDER.map((s) => (
            <li key={s} className="flex items-center gap-2 font-semibold">
              <span className={cn("size-2.5 rounded-full", BAR_CLASS[s])} aria-hidden />
              {label(s)} <span>{counts[s]}</span>
              {total > 0 && <span className="font-normal text-ink-subtle">({Math.round((counts[s] / total) * 100)}%)</span>}
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button asChild variant="soft">
          <Link href="/watchlist" data-testid="open-watchlist">
            {t("profile.openWatchlist")} <ArrowRight aria-hidden />
          </Link>
        </Button>
        {extraTotal > 0 && <span className="text-body-sm text-ink-muted">{t("profile.onlyAniGate", { count: extraTotal })}</span>}
      </div>

      <Section id="p-activity" title={t("profile.activity")}>
        {activity.ok ? <ActivityCalendar activity={activity.value} /> : <ErrorState detail={activity.error} />}
      </Section>
    </div>
  );
}
