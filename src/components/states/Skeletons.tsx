import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Skeleton alla misura finale di ciò che arriva (task 007), uno per tipo di
 * blocco. La regione è `aria-busy` e annuncia il caricamento ai lettori di schermo.
 */
function Busy({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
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
export function PosterRowSkeleton({ label = "Caricamento…" }: { label?: string }) {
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
export function PosterGridSkeleton({ count = 12, columns = "6", label = "Caricamento…" }: { count?: number; columns?: "6" | "7"; label?: string }) {
  return (
    <Busy
      label={label}
      className={cn(
        "grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-5",
        columns === "7" ? "xl:grid-cols-7" : "xl:grid-cols-6",
      )}
    >
      {repeat(count).map((i) => (
        <PosterSkeleton key={i} />
      ))}
    </Busy>
  );
}

/** Griglia di card 16:9 (Continua a guardare). */
export function StillGridSkeleton({ label = "Caricamento…" }: { label?: string }) {
  return (
    <Busy label={label} className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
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
export function RowsSkeleton({ rows = 6, label = "Caricamento…", tall = false }: { rows?: number; label?: string; tall?: boolean }) {
  return (
    <Busy label={label} className="space-y-2">
      {repeat(rows).map((i) => (
        <div key={i} className={cn("flex items-center gap-3 rounded-lg border border-line bg-surface-100 p-3", tall && "py-4")}>
          <Skeleton className="h-[58px] w-[42px] shrink-0 rounded-sm" />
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
    <Busy label="Carico i titoli in evidenza…" className="flex h-full flex-col justify-end gap-4 pb-24">
      <Skeleton className="h-12 w-2/3 max-w-xl rounded-md" />
      <Skeleton className="h-3.5 w-1/3 max-w-xs rounded-full" />
      <Skeleton className="h-3.5 w-full max-w-lg rounded-full" />
      <Skeleton className="h-3.5 w-4/5 max-w-md rounded-full" />
      <div className="flex gap-3 pt-2">
        <Skeleton className="h-12 w-36 rounded-sm" />
        <Skeleton className="h-12 w-28 rounded-sm" />
        <Skeleton className="size-12 rounded-sm" />
      </div>
    </Busy>
  );
}

/** Player 16:9 con la riga opzioni sotto (pagina watch, task 009). */
export function PlayerSkeleton() {
  return (
    <Busy label="Preparo il player…" className="flex flex-col gap-2">
      <Skeleton className="aspect-video w-full rounded-lg" />
      <Skeleton className="h-10 w-full rounded-full" />
    </Busy>
  );
}

/** Pannello episodi: intestazione, ricerca e righe (pagina watch, task 009). */
export function EpisodePanelSkeleton() {
  return (
    <Busy label="Carico gli episodi…" className="flex h-full min-h-80 flex-col overflow-hidden rounded-lg border border-line bg-surface-100">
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
    <Busy label="Cerco stagioni e titoli collegati…" className="flex flex-wrap gap-2">
      {repeat(4).map((i) => (
        <Skeleton key={i} className="h-14 w-24 rounded-md" />
      ))}
    </Busy>
  );
}

/** Schedule della home (task 009): striscia dei 7 giorni e righe. */
export function ScheduleSkeleton() {
  return (
    <Busy label="Carico lo schedule…" className="space-y-3">
      <div className="grid grid-cols-7 gap-1 rounded-lg border border-line bg-surface-100 p-1">
        {repeat(7).map((i) => (
          <Skeleton key={i} className="h-[52px] rounded-md" />
        ))}
      </div>
      {repeat(5).map((i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-2 py-3">
          <Skeleton className="h-4 w-12 rounded-full" />
          <Skeleton className="h-[58px] w-[42px] shrink-0 rounded-sm" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </Busy>
  );
}
