import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { getI18n } from "@/i18n/server";
import type { Activity } from "@/server/progress";

/** Etichette delle righe: lunedì, mercoledì, venerdì (1 gennaio 2024 era lunedì). */
const ROW_DAYS = [1, null, 3, null, 5, null, null];

/** Intensità 0-4 a soglie di minuti nel giorno (task 011): 0, 1-30, 31-60, 61-120, oltre 120. */
const LEVEL_MAX_MINUTES = [0, 30, 60, 120];
function level(minutes: number): number {
  const i = LEVEL_MAX_MINUTES.findIndex((max) => minutes <= max);
  return i === -1 ? 4 : i;
}
/** Scala "heat" del design (task 007): da superficie vuota ad accento pieno. */
const LEVEL_CLASS = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];

const parseDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};

/**
 * Activity calendar (task 006): ultime 60 settimane, 7 righe (lun→dom).
 * Task 011: minuti guardati per giorno; tooltip con data e "N min" (sopra
 * l'ora "X h Y min"), totale in ore sopra la griglia.
 */
export async function ActivityCalendar({ activity }: { activity: Activity }) {
  const { t, f } = await getI18n();
  const duration = (minutes: number) =>
    minutes < 60 ? t("activity.minutes", { n: minutes }) : t("activity.hoursMinutes", { h: Math.floor(minutes / 60), m: minutes % 60 });
  const rowLabels = ROW_DAYS.map((d) => (d ? f.weekdayShort(new Date(2024, 0, d)) : ""));
  const totalHours = Math.round((activity.totalMinutes / 60) * 10) / 10;
  return (
    <div className="space-y-4 rounded-lg border border-line bg-surface-100 p-5">
      <p className="text-body text-ink-muted" data-testid="activity-total">
        <span className="text-title-md text-ink">{t("activity.hours", { n: f.number(totalHours) })}</span> {t("activity.total")}
      </p>
      <TooltipProvider delayDuration={100}>
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1">
            <div className="grid grid-rows-[auto_repeat(7,0.75rem)] gap-[3px] pr-1 text-[10px] text-ink-subtle">
              <span>&nbsp;</span>
              {rowLabels.map((l, i) => (
                <span key={i} className="leading-3">
                  {l}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]" role="grid" aria-label={t("activity.label")} data-testid="activity-calendar">
              {activity.weeks.map((week, wi) => {
                const first = week[0] ? parseDay(week[0].date) : null;
                const showMonth = first !== null && (wi === 0 || first.getDate() <= 7);
                return (
                  <div key={week[0]?.date ?? wi} role="row" className="grid grid-rows-[auto_repeat(7,0.75rem)] gap-[3px]">
                    <span className="h-3 text-[10px] leading-3 text-ink-subtle">{showMonth && first ? f.monthShort(first) : ""}</span>
                    {week.map((d) => (
                      <Tooltip key={d.date}>
                        <TooltipTrigger asChild>
                          <span
                            role="gridcell"
                            tabIndex={0}
                            data-date={d.date}
                            data-minutes={d.minutes}
                            aria-label={`${f.dayLong(parseDay(d.date))}: ${duration(d.minutes)}`}
                            className={`block size-3 rounded-[3px] transition-transform duration-150 hover:scale-125 ${LEVEL_CLASS[level(d.minutes)]}`}
                          />
                        </TooltipTrigger>
                        <TooltipContent>
                          {f.dayLong(parseDay(d.date))}: {duration(d.minutes)}
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </TooltipProvider>
      <div className="flex items-center justify-end gap-1 text-caption text-ink-subtle" aria-hidden>
        {t("activity.less")}
        {LEVEL_CLASS.map((c) => (
          <span key={c} className={`size-3 rounded-[3px] ${c}`} />
        ))}
        {t("activity.more")}
      </div>
    </div>
  );
}
