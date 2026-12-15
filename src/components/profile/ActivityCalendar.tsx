import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { Activity } from "@/server/progress";

const DATE = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const MONTH = new Intl.DateTimeFormat("it-IT", { month: "short" });
const ROW_LABELS = ["Lun", "", "Mer", "", "Ven", "", ""];

/** Intensità 0-4 rispetto al giorno più attivo. */
function level(count: number, max: number): number {
  if (count === 0 || max === 0) return 0;
  return Math.min(4, Math.ceil((count / max) * 4));
}
const LEVEL_CLASS = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"];

const parseDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const episodes = (n: number) => `${n} ${n === 1 ? "episodio" : "episodi"}`;

/**
 * Activity calendar (task 006): ultime 60 settimane, 7 righe (lun→dom),
 * intensità per episodi visti nel giorno, tooltip con data e numero.
 */
export function ActivityCalendar({ activity }: { activity: Activity }) {
  const max = Math.max(0, ...activity.weeks.flat().map((d) => d.count));
  return (
    <div className="space-y-2">
      <p className="text-sm" data-testid="activity-total">
        {episodes(activity.total)} nelle ultime 60 settimane
      </p>
      <TooltipProvider delayDuration={100}>
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1">
            <div className="grid grid-rows-[auto_repeat(7,0.75rem)] gap-[3px] pr-1 text-[10px] text-muted-foreground">
              <span>&nbsp;</span>
              {ROW_LABELS.map((l, i) => (
                <span key={i} className="leading-3">
                  {l}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]" role="grid" aria-label="Episodi visti per giorno" data-testid="activity-calendar">
              {activity.weeks.map((week, wi) => {
                const first = week[0] ? parseDay(week[0].date) : null;
                const showMonth = first !== null && (wi === 0 || first.getDate() <= 7);
                return (
                  <div key={week[0]?.date ?? wi} role="row" className="grid grid-rows-[auto_repeat(7,0.75rem)] gap-[3px]">
                    <span className="h-3 text-[10px] leading-3 text-muted-foreground">{showMonth && first ? MONTH.format(first) : ""}</span>
                    {week.map((d) => (
                      <Tooltip key={d.date}>
                        <TooltipTrigger asChild>
                          <span
                            role="gridcell"
                            tabIndex={0}
                            data-date={d.date}
                            data-count={d.count}
                            aria-label={`${DATE.format(parseDay(d.date))}: ${episodes(d.count)}`}
                            className={`block size-3 rounded-[2px] ${LEVEL_CLASS[level(d.count, max)]}`}
                          />
                        </TooltipTrigger>
                        <TooltipContent>
                          {DATE.format(parseDay(d.date))}: {episodes(d.count)}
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
      <div className="flex items-center gap-1 text-xs text-muted-foreground" aria-hidden>
        Meno
        {LEVEL_CLASS.map((c) => (
          <span key={c} className={`size-3 rounded-[2px] ${c}`} />
        ))}
        Più
      </div>
    </div>
  );
}
