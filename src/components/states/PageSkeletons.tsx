import { HeroFrame } from "@/components/home/HeroFrame";
import { T } from "@/components/i18n/I18nProvider";
import type { MessageKey } from "@/i18n";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  EpisodePanelSkeleton,
  HeroSkeleton,
  PlayerSkeleton,
  PosterGridSkeleton,
  PosterRowSkeleton,
  RowsSkeleton,
  SeasonTilesSkeleton,
  StillGridSkeleton,
} from "./Skeletons";

/**
 * Skeleton di pagina intera (task 009) per i `loading.tsx`: riproducono la
 * forma reale della pagina (sezioni, card, tabelle) con lo sheen degli
 * skeleton, al posto della scritta "Caricamento…". Header e layout restano.
 */

const repeat = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Titolo di sezione (18px) con spazio per "See all". */
function SectionTitle({ wide = false }: { wide?: boolean }) {
  return (
    <div className="flex min-h-8.5 items-center justify-between gap-3">
      <Skeleton className={cn("h-5 rounded-full", wide ? "w-52" : "w-40")} />
      <Skeleton className="h-7 w-20 rounded-full" />
    </div>
  );
}

/** Intestazione di pagina: titolo `display-lg` e descrizione. */
function HeaderSkeleton({ description = true }: { description?: boolean }) {
  return (
    <div className="space-y-2.5">
      <Skeleton className="h-9 w-56 rounded-md" />
      {description && <Skeleton className="h-4 w-full max-w-lg rounded-full" />}
    </div>
  );
}

function TableSkeleton({ rows = 8, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface-100">
      <div className="flex gap-6 border-b border-line px-4 py-3">
        {repeat(columns).map((i) => (
          <Skeleton key={i} className="h-3 w-20 rounded-full" />
        ))}
      </div>
      {repeat(rows).map((i) => (
        <div key={i} className="flex items-center gap-6 border-b border-line px-4 py-3.5 last:border-0">
          <Skeleton className="h-4 w-1/3 rounded-full" />
          {repeat(columns - 1).map((c) => (
            <Skeleton key={c} className="h-4 w-20 rounded-full" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Home: hero, continua a guardare, trending, discover + top anime, schedule, coming soon. */
export function HomePageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">
        <T k={label} />
      </span>
      <HeroFrame>
        <HeroSkeleton />
      </HeroFrame>
      <div className="relative -mt-12 flex flex-col gap-12">
        <div className="space-y-4">
          <SectionTitle wide />
          <StillGridSkeleton />
        </div>
        <div className="space-y-4">
          <SectionTitle />
          <PosterRowSkeleton />
        </div>
        <div className="grid gap-12 columns:grid-cols-[var(--grid-main-rail)] columns:gap-8">
          <div className="space-y-4">
            <SectionTitle />
            <Skeleton className="h-10 w-72 rounded-full" />
            <PosterGridSkeleton count={12} />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-6 w-36 rounded-full" />
            <RowsSkeleton rows={10} />
          </div>
        </div>
        <div className="space-y-4">
          <SectionTitle />
          <Skeleton className="h-15 w-full rounded-lg" />
          <RowsSkeleton rows={5} />
        </div>
      </div>
    </div>
  );
}

/** Pagina watch: come la pagina, player ed episodi affiancati da 900 px. */
export function WatchPageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">
        <T k={label} />
      </span>
      <div className="grid gap-x-4 gap-y-6 [grid-template-areas:'player'_'info'_'episodes'] columns:grid-cols-[var(--grid-main-rail)] columns:[grid-template-areas:'player_episodes'_'info_info']">
        <div className="min-w-0 [grid-area:player]">
          <PlayerSkeleton />
        </div>
        <div className="relative min-h-80 min-w-0 [grid-area:episodes]">
          <div className="columns:absolute columns:inset-0">
            <EpisodePanelSkeleton />
          </div>
        </div>
        <div className="min-w-0 [grid-area:info]">
          <InfoCardSkeleton />
        </div>
      </div>
    </div>
  );
}

/** Card info della scheda (task 012): copertina, titolo e generi, pannello dei dati, sinossi e stagioni, come AnimeInfo. */
export function InfoCardSkeleton() {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-5 gap-y-6 rounded-lg border border-line bg-surface-100 p-4 [grid-template-areas:'cover_head'_'panel_panel'_'body_body'] sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-6 sm:p-6 columns:grid-cols-[var(--grid-anime-info)] columns:grid-rows-[auto_1fr] columns:gap-x-8 columns:p-8 columns:[grid-template-areas:'cover_head_panel'_'cover_body_panel']">
      <Skeleton className="aspect-[2/3] w-full rounded-md [grid-area:cover]" />
      <div className="min-w-0 space-y-3 self-center [grid-area:head] columns:self-start">
        <Skeleton className="h-10 w-2/3 rounded-md" />
        <div className="flex flex-wrap gap-1.5">
          {repeat(4).map((i) => (
            <Skeleton key={i} className="h-7 w-20 rounded-full" />
          ))}
        </div>
      </div>
      <div className="min-w-0 space-y-4 self-start rounded-lg border border-line p-4 sm:p-5 [grid-area:panel]">
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
        <div className="space-y-3">
          {repeat(6).map((i) => (
            <Skeleton key={i} className="h-5 w-full rounded-full" />
          ))}
        </div>
      </div>
      <div className="min-w-0 space-y-2 [grid-area:body]">
        {repeat(5).map((i) => (
          <Skeleton key={i} className={cn("h-3.5 rounded-full", i === 4 ? "w-1/2" : "w-full max-w-[80ch]")} />
        ))}
        <div className="pt-5">
          <SeasonTilesSkeleton />
        </div>
      </div>
    </div>
  );
}

/** Profilo: intestazione con avatar e contatori, distribuzione, liste a schede, calendario. */
export function ProfilePageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="space-y-10">
      <span className="sr-only">
        <T k={label} />
      </span>
      <div className="rounded-xl border border-line bg-surface-100 p-6 sm:p-8">
        <div className="flex items-center gap-5">
          <Skeleton className="size-24 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5">
            <Skeleton className="h-9 w-48 rounded-md" />
            <Skeleton className="h-4 w-64 rounded-full" />
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5">
          {repeat(5).map((i) => (
            <div key={i} className="space-y-2 bg-surface-100 px-4 py-3.5">
              <Skeleton className="h-3 w-20 rounded-full" />
              <Skeleton className="h-7 w-10 rounded-md" />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-5 w-36 rounded-full" />
        <Skeleton className="h-3 w-full rounded-full" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-11 w-full max-w-xl rounded-full" />
        <TableSkeleton rows={5} columns={6} />
      </div>
      <Skeleton className="h-48 w-full rounded-lg" />
    </div>
  );
}

/** Watchlist e cronologia: intestazione, filtri a pillola e tabella. */
export function TablePageSkeleton({ label, tabs = false }: { label: MessageKey; tabs?: boolean }) {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">
        <T k={label} />
      </span>
      <HeaderSkeleton />
      {tabs && <Skeleton className="h-11 w-full max-w-xl rounded-full" />}
      <TableSkeleton />
    </div>
  );
}

/** Notifiche: intestazione e righe in scheda. */
export function NotificationsPageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-3xl space-y-6">
      <span className="sr-only">
        <T k={label} />
      </span>
      <HeaderSkeleton />
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface-100">
        {repeat(6).map((i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3 rounded-full" />
              <Skeleton className="h-3 w-1/3 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Impostazioni: indice delle sezioni a sinistra e una scheda per sezione. */
export function SettingsPageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">
        <T k={label} />
      </span>
      <HeaderSkeleton description={false} />
      <div className="grid gap-6 columns:grid-cols-[var(--grid-settings)] columns:gap-8">
        <div className="flex min-w-0 gap-1 overflow-hidden columns:flex-col">
          {repeat(6).map((i) => (
            <Skeleton key={i} className="h-10 w-28 rounded-md columns:w-full" />
          ))}
        </div>
        <div className="space-y-6">
          {repeat(3).map((i) => (
            <div key={i} className="space-y-5 rounded-lg border border-line bg-surface-100 p-5 sm:p-6">
              <div className="space-y-2">
                <Skeleton className="h-5 w-40 rounded-full" />
                <Skeleton className="h-3.5 w-2/3 rounded-full" />
              </div>
              <Skeleton className="h-10 w-full max-w-md rounded-md" />
              <Skeleton className="h-10 w-full max-w-md rounded-md" />
              <Skeleton className="h-10 w-32 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Ricerca: titolo, scheda dei filtri, lettere e griglia. */
export function SearchPageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">
        <T k={label} />
      </span>
      <Skeleton className="h-10 w-64 rounded-md" />
      <div className="space-y-4 rounded-lg border border-line bg-surface-100 p-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 columns:grid-cols-9">
          {repeat(8).map((i) => (
            <div key={i} className={cn("min-w-0 space-y-1.5", i === 0 && "col-span-2")}>
              <Skeleton className="h-3 w-16 max-w-full rounded-full" />
              <Skeleton className="h-10 w-full rounded-md" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {repeat(12).map((i) => (
            <Skeleton key={i} className="h-8 w-20 rounded-full" />
          ))}
        </div>
        <Skeleton className="h-8 w-full rounded-md" />
      </div>
      <PosterGridSkeleton count={21} columns="7" />
    </div>
  );
}

/** Accesso, registrazione, associazione: scheda centrata con i campi. */
export function AuthPageSkeleton({ label }: { label: MessageKey }) {
  return (
    <div role="status" aria-busy="true" className="flex min-h-[calc(100dvh-14rem)] items-center justify-center py-8">
      <span className="sr-only">
        <T k={label} />
      </span>
      <div className="w-full max-w-105 space-y-6 rounded-xl border border-line-strong bg-surface-100/85 p-6 sm:p-8">
        <div className="space-y-3">
          <Skeleton className="h-7 w-32 rounded-md" />
          <Skeleton className="h-6 w-24 rounded-md" />
          <Skeleton className="h-3.5 w-full rounded-full" />
        </div>
        {repeat(2).map((i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-3 w-24 rounded-full" />
            <Skeleton className="h-10 w-full rounded-md" />
          </div>
        ))}
        <Skeleton className="h-12 w-full rounded-full" />
      </div>
    </div>
  );
}
