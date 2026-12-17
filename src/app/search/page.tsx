import { z } from "zod";
import { MediaGrid } from "@/components/media/MediaGrid";
import { LetterFilter } from "@/components/search/LetterFilter";
import { Pagination } from "@/components/search/Pagination";
import { SearchForm } from "@/components/search/SearchForm";
import { ErrorState } from "@/components/states/StateBlocks";
import { Card } from "@/components/ui/card";
import type { I18n, MessageKey } from "@/i18n";
import { getI18n } from "@/i18n/server";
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

const FILTER_NAMES: Partial<Record<keyof SearchFilters, MessageKey>> = {
  q: "search.text",
  genres: "search.genres",
  tag: "search.tag",
  year: "search.year",
  season: "search.season",
  format: "search.format",
  status: "search.status",
  studio: "search.studio",
  sort: "search.sort",
};

/** Avviso sulla modalità: quali filtri non valgono e perché. */
function ModeNotice({ result, i18n: { t } }: { result: SearchResult; i18n: I18n }) {
  const ignoredList = result.ignored.map((k) => {
    const key = FILTER_NAMES[k];
    return key ? t(key).toLowerCase() : k;
  });
  const ignored = ignoredList.length > 0 ? ` ${t("search.ignored", { list: ignoredList.join(", ") })}` : "";
  if (result.mode === "local" || result.mode === "studio") {
    return (
      <p role="note" className="rounded-md border border-line bg-surface-100 px-4 py-3 text-body-sm text-ink-muted">
        {result.mode === "local" ? t("search.localMode") : t("search.studioMode", { name: result.studioName ?? "" })}
        {ignored}
      </p>
    );
  }
  return null;
}

/** "Risultati per X" e numero totale (esatto, oppure "oltre N" finché AniList ha altre pagine). */
function ResultsHeading({ filters, result, i18n: { t, tn } }: { filters: SearchFilters; result: SearchResult | null; i18n: I18n }) {
  const what = filters.q?.trim();
  const count = result ? (result.totalExact ? tn("search.count", result.total) : tn("search.countOver", result.total)) : null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <h1 className="text-display-lg">{what ? t("search.resultsFor", { query: what }) : t("search.results")}</h1>
      {count && (
        <span className="text-body text-ink-muted tabular-nums" data-testid="results-count">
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
  const i18n = await getI18n();
  const { t } = i18n;

  return (
    <div className="space-y-6">
      <ResultsHeading filters={filters} result={result.ok ? result.value : null} i18n={i18n} />
      <Card className="gap-4">
        {/* key: i campi usano defaultValue, quindi a ogni nuova ricerca (anche da link) il form si ricrea coi filtri dell'URL. */}
        <SearchForm key={searchHref(params)} filters={filters} genres={genres.ok ? genres.value : []} tags={tags.ok ? tags.value : []} years={years} />
        <div className="border-t border-line pt-4">
          <LetterFilter current={filters.letter} hrefFor={letterHref} />
        </div>
      </Card>
      {result.ok ? (
        <div className="space-y-5">
          <ModeNotice result={result.value} i18n={i18n} />
          <MediaGrid items={result.value.items} columns="7" align="left" emptyText={t("search.noResults")} />
          <Pagination page={result.value.page} hasNextPage={result.value.hasNextPage} lastPage={result.value.lastPage} hrefFor={hrefFor} />
        </div>
      ) : (
        <ErrorState text={t("search.error")} detail={result.error} />
      )}
    </div>
  );
}
