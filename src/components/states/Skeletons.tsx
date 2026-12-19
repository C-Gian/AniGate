import { AppLoader } from "@/components/brand/AppLoader";
import { T } from "@/components/i18n/I18nProvider";
import { mediaGridClass } from "@/components/media/MediaGrid";
import type { MessageKey } from "@/i18n";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton alla misura finale di ciò che arriva (task 007), uno per tipo di
 * blocco. La regione è `aria-busy` e annuncia il caricamento ai lettori di schermo.
 */
function Busy({ label, className, children }: { label: MessageKey; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">
        <T k={label} />
      </span>
      {children}
    </div>
  );
}

const repeat = (n: number) => Array.from({ length: n }, (_, i) => i);

function PosterSkeleton() {
  return (
    <div className="space-y-2">
      <Skeleton className="aspect-[2/3] w-full rounded-md" />
      <Skeleton className="mx-auto h-3 w-4/5 rounded-full" />
      <Skeleton className="mx-auto h-3 w-1/2 rounded-full" />
    </div>
  );
}

/** Riga orizzontale di poster (Trending now, Coming soon). */
export function PosterRowSkeleton({ label = "loading.generic" }: { label?: MessageKey }) {
  return (
    <Busy label={label} className="flex gap-4 overflow-hidden">
      {repeat(8).map((i) => (
        <div key={i} className="w-poster-sm shrink-0 sm:w-poster">
          <PosterSkeleton />
        </div>
      ))}
    </Busy>
  );
}

/** Griglia di poster (Discover, ricerca, consigliati). */
export function PosterGridSkeleton({ count = 12, columns = "fill", label = "loading.generic" }: { count?: number; columns?: "fill" | "7"; label?: MessageKey }) {
  return (
    <Busy label={label} className={mediaGridClass(columns)}>
      {repeat(count).map((i) => (
        <PosterSkeleton key={i} />
      ))}
    </Busy>
  );
}

/** Griglia di card 16:9 (Continua a guardare). */
export function StillGridSkeleton({ label = "loading.generic" }: { label?: MessageKey }) {
  return (
    <Busy label={label} className="grid grid-cols-2 gap-4 sm:grid-cols-3 columns:grid-cols-4">
      {repeat(8).map((i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="aspect-video w-full rounded-md" />
          <Skeleton className="h-3.5 w-3/4 rounded-full" />
          <Skeleton className="h-3 w-1/2 rounded-full" />
        </div>
      ))}
    </Busy>
  );
}

/** Righe (classifica, schedule, liste). */
/** `compact`: righe della classifica Top anime (task 009, poster 34×48). */
export function RowsSkeleton({
  rows = 6,
  label = "loading.generic",
  tall = false,
  compact = false,
}: {
  rows?: number;
  label?: MessageKey;
  tall?: boolean;
  compact?: boolean;
}) {
  return (
    <Busy label={label} className="space-y-2">
      {repeat(rows).map((i) => (
        <div key={i} className={cn("flex items-center gap-3 rounded-lg border border-line bg-surface-100 p-3", tall && "py-4", compact && "rounded-md py-1.5")}>
          <Skeleton className={cn("h-14.5 w-10.5 shrink-0 rounded-sm", compact && "h-12 w-8.5 rounded-xs")} />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/3 rounded-full" />
            <Skeleton className="h-3 w-1/3 rounded-full" />
          </div>
        </div>
      ))}
    </Busy>
  );
}

/** Banner del carousel. */
export function HeroSkeleton() {
  return (
    <Busy label="loading.hero" className="flex h-full flex-col gap-4 pt-40 sm:pt-[max(9rem,11vw)]">
      <Skeleton className="h-12 w-2/3 max-w-xl rounded-md" />
      <Skeleton className="h-3.5 w-1/3 max-w-xs rounded-full" />
      <Skeleton className="h-3.5 w-full max-w-lg rounded-full" />
      <Skeleton className="h-3.5 w-4/5 max-w-md rounded-full" />
      <div className="flex gap-3 pt-2">
        <Skeleton className="h-12 w-36 rounded-full" />
        <Skeleton className="h-12 w-28 rounded-full" />
      </div>
    </Busy>
  );
}

/** Player 16:9 con la riga opzioni sotto (pagina watch, task 009). */
export function PlayerSkeleton() {
  return (
    <div data-watch-video className="group-[:fullscreen]/watch:grid group-[:fullscreen]/watch:place-items-center group-[:fullscreen]/watch:bg-black">
      <Busy label="loading.player" className="flex w-full flex-col gap-2">
        <Skeleton className="aspect-video w-full rounded-lg group-[:fullscreen]/watch:hidden" />
        <Skeleton className="h-10 w-full rounded-full group-[:fullscreen]/watch:hidden" />
        <div className="mx-auto hidden group-[:fullscreen]/watch:block">
          <AppLoader size={88} />
        </div>
      </Busy>
    </div>
  );
}

/** Pannello episodi: intestazione, ricerca e righe (pagina watch, task 009). */
export function EpisodePanelSkeleton() {
  return (
    <Busy label="loading.episodes" className="flex h-full min-h-80 flex-col overflow-hidden rounded-lg border border-line bg-surface-100">
      <div className="space-y-3 border-b border-line p-4">
        <Skeleton className="h-5 w-32 rounded-full" />
        <Skeleton className="h-9 w-full rounded-md" />
      </div>
      <div className="flex-1 space-y-1.5 p-3">
        {repeat(8).map((i) => (
          <Skeleton key={i} className="h-9 w-full rounded-md" />
        ))}
      </div>
    </Busy>
  );
}

/** Riquadri di "Stagioni e correlati" (task 009). */
export function SeasonTilesSkeleton() {
  return (
    <Busy label="loading.seasons" className="flex flex-wrap gap-2.5">
      {repeat(4).map((i) => (
        <Skeleton key={i} className="h-16 w-30 rounded-md" />
      ))}
    </Busy>
  );
}

/** Schedule della home (task 009): striscia dei 7 giorni e righe. */
export function ScheduleSkeleton() {
  return (
    <Busy label="loading.schedule" className="space-y-3">
      <div className="grid grid-cols-7 gap-1 rounded-lg border border-line bg-surface-100 p-1">
        {repeat(7).map((i) => (
          <Skeleton key={i} className="h-13 rounded-md" />
        ))}
      </div>
      {repeat(5).map((i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-2 py-3">
          <Skeleton className="h-4 w-12 rounded-full" />
          <Skeleton className="h-14.5 w-10.5 shrink-0 rounded-sm" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </Busy>
  );
}
