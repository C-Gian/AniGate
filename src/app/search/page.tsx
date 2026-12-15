import { z } from "zod";
import { MediaGrid } from "@/components/media/MediaGrid";
import { Pagination } from "@/components/search/Pagination";
import { SearchForm } from "@/components/search/SearchForm";
import { ErrorState } from "@/components/states/StateBlocks";
import { getGenres, searchAnime } from "@/server/anilist/api";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { FORMATS, SEASONS, STATUSES, type SearchFilters } from "@/server/anilist/types";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || Array.isArray(v) ? undefined : v), schema.optional()).catch(undefined);

const FiltersSchema = z.object({
  q: optional(z.string().max(100)),
  genre: optional(z.string().max(40)),
  year: optional(z.coerce.number().int().min(1940).max(2100)),
  season: optional(z.enum(SEASONS)),
  format: optional(z.enum(FORMATS)),
  status: optional(z.enum(STATUSES)),
  page: optional(z.coerce.number().int().min(1).max(100)),
});

export default async function SearchPage({ searchParams }: Props) {
  await requireUser();
  const filters: SearchFilters = FiltersSchema.parse(await searchParams);
  const thisYear = new Date().getUTCFullYear();
  const years = Array.from({ length: thisYear + 2 - 1970 }, (_, i) => thisYear + 1 - i);

  const genres = await attempt(() => getGenres());
  const result = await attempt(() => searchAnime(filters));
  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, page })) if (v !== undefined && v !== "") params.set(k, String(v));
    return `/search?${params.toString()}`;
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Cerca</h1>
      <SearchForm filters={filters} genres={genres.ok ? genres.value : []} years={years} />
      {result.ok ? (
        <div className="space-y-4">
          <MediaGrid items={result.value.items} emptyText="Nessun risultato con questi filtri." />
          <Pagination page={result.value.page} hasNextPage={result.value.hasNextPage} hrefFor={hrefFor} />
        </div>
      ) : (
        <ErrorState text="Ricerca non disponibile in questo momento." detail={result.error} />
      )}
    </div>
  );
}
