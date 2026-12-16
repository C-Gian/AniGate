import { PosterGridSkeleton } from "@/components/states/Skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** Caricamento della ricerca (task 007): titolo, scheda dei filtri e griglia alla misura finale. */
export default function Loading() {
  return (
    <div className="space-y-6">
      <Skeleton className="block h-10 w-64 rounded-md" />
      <Skeleton className="block h-56 w-full rounded-lg" />
      <PosterGridSkeleton count={21} columns="7" label="Ricerca in corso…" />
    </div>
  );
}
