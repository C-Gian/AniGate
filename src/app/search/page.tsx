import { z } from "zod";
import { MediaGrid } from "@/components/media/MediaGrid";
import { LetterFilter } from "@/components/search/LetterFilter";
import { Pagination } from "@/components/search/Pagination";
import { SearchForm } from "@/components/search/SearchForm";
import { ErrorState } from "@/components/states/StateBlocks";
import { searchHref } from "@/lib/links";
import { getGenres, getTags, searchAnime } from "@/server/anilist/api";
import { requireUser } from "@/server/account/current";
import { attempt } from "@/server/attempt";
import { FORMATS, LETTERS, SEASONS, SORTS, STATUSES, type SearchFilters, type SearchResult } from "@/server/anilist/types";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || Array.isArray(v) ? undefined : v), schema.optional()).catch(undefined);

/** Parametri GET validati con Zod (SPEC §10): un valore non valido è ignorato. */
const FiltersSchema = z.object({
  q: optional(z.string().max(100)),
  genre: z
    .preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(z.string().min(1).max(40)).max(20))
    .catch([]),
  tag: optional(z.string().max(60)),
  year: optional(z.coerce.number().int().min(1940).max(2100)),
  season: optional(z.enum(SEASONS)),
  format: optional(z.enum(FORMATS)),
  status: optional(z.enum(STATUSES)),
  studio: optional(z.string().trim().max(60)),
  sort: optional(z.enum(SORTS)),
  letter: optional(z.enum(LETTERS)),
  page: optional(z.coerce.number().int().min(1).max(500)),
});

const FILTER_NAMES: Partial<Record<keyof SearchFilters, string>> = {
  q: "testo",
  genres: "generi",
  tag: "tag",
  year: "anno",
  season: "stagione",
  format: "formato",
  status: "stato",
  studio: "studio",
  sort: "ordinamento",
};

/** Avviso sulla modalità: quali filtri non valgono e perché. */
function ModeNotice({ result }: { result: SearchResult }) {
  const ignored = result.ignored.map((k) => FILTER_NAMES[k] ?? k).join(", ");
  if (result.mode === "local") {
    return (
      <p role="note" className="text-sm text-muted-foreground">
        Il filtro per lettera usa solo il catalogo locale (titoli già visti dall&apos;app): AniList non filtra per iniziale.
        {ignored && ` Non applicati: ${ignored}.`}
      </p>
    );
  }
  if (result.mode === "studio") {
    return (
      <p role="note" className="text-sm text-muted-foreground">
        Anime dello studio {result.studioName ?? ""}: AniList non combina lo studio con gli altri filtri.
        {ignored && ` Non applicati: ${ignored}.`}
      </p>
    );
  }
  return null;
}

/** "Risultati per X" e numero totale (esatto, oppure "oltre N" finché AniList ha altre pagine). */
function ResultsHeading({ filters, result }: { filters: SearchFilters; result: SearchResult | null }) {
  const what = filters.q?.trim();
  const count = result
    ? result.totalExact
      ? `${result.total} ${result.total === 1 ? "titolo" : "titoli"}`
      : `oltre ${result.total} titoli`
    : null;
  return (
    <div className="flex flex-wrap items-baseline gap-3">
      <h1 className="text-xl font-semibold">{what ? `Risultati per "${what}"` : "Risultati"}</h1>
      {count && (
        <span className="text-sm text-muted-foreground" data-testid="results-count">
          {count}
        </span>
      )}
    </div>
  );
}

export default async function SearchPage({ searchParams }: Props) {
  await requireUser();
  const { genre, ...rest } = FiltersSchema.parse(await searchParams);
  const filters: SearchFilters = { ...rest, genres: genre };
  const thisYear = new Date().getUTCFullYear();
  const years = Array.from({ length: thisYear + 2 - 1960 }, (_, i) => thisYear + 1 - i);

  const [genres, tags, result] = await Promise.all([
    attempt(() => getGenres()),
    attempt(() => getTags()),
    attempt(() => searchAnime(filters)),
  ]);
  const params = { ...rest, genre };
  const hrefFor = (page: number) => searchHref({ ...params, page });
  const letterHref = (letter: string | null) => searchHref({ ...params, letter: letter ?? undefined, page: undefined });

  return (
    <div className="space-y-6">
      <ResultsHeading filters={filters} result={result.ok ? result.value : null} />
      {/* key: i campi usano defaultValue, quindi a ogni nuova ricerca (anche da link) il form si ricrea coi filtri dell'URL. */}
      <SearchForm key={searchHref(params)} filters={filters} genres={genres.ok ? genres.value : []} tags={tags.ok ? tags.value : []} years={years} />
      <LetterFilter current={filters.letter} hrefFor={letterHref} />
      {result.ok ? (
        <div className="space-y-4">
          <ModeNotice result={result.value} />
          <MediaGrid items={result.value.items} emptyText="Nessun risultato con questi filtri." />
          <Pagination page={result.value.page} hasNextPage={result.value.hasNextPage} lastPage={result.value.lastPage} hrefFor={hrefFor} />
        </div>
      ) : (
        <ErrorState text="Ricerca non disponibile in questo momento." detail={result.error} />
      )}
    </div>
  );
}
