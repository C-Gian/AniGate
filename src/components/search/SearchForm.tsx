import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FORMATS, SEASONS, SORTS, STATUSES, type SearchFilters } from "@/server/anilist/types";
import { FORMAT_LABELS, SEASON_LABELS, SORT_LABELS, STATUS_LABELS } from "@/lib/labels";

const selectClass = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

function Select({
  name,
  labelText,
  value,
  options,
  anyLabel = "Tutti",
}: {
  name: string;
  labelText: string;
  value: string | undefined;
  options: { value: string; label: string }[];
  anyLabel?: string;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`f-${name}`}>{labelText}</Label>
      <select id={`f-${name}`} name={name} defaultValue={value ?? ""} className={selectClass}>
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Filtri della ricerca (task 006): form GET, quindi lo stato è tutto
 * nell'URL (pagina condivisibile, tasto indietro). Generi come chip multipli.
 */
export function SearchForm({
  filters,
  genres,
  tags,
  years,
}: {
  filters: SearchFilters;
  genres: string[];
  tags: string[];
  years: number[];
}) {
  const selected = new Set(filters.genres ?? []);
  return (
    <form action="/search" method="get" aria-label="Filtri" className="space-y-4">
      {filters.letter && <input type="hidden" name="letter" value={filters.letter} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        <div className="col-span-2 space-y-1">
          <Label htmlFor="f-q">Testo</Label>
          <Input id="f-q" name="q" type="search" defaultValue={filters.q ?? ""} placeholder="Titolo…" />
        </div>
        <Select name="format" labelText="Formato" value={filters.format} options={FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))} />
        <Select name="year" labelText="Anno" value={filters.year?.toString()} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
        <Select name="season" labelText="Stagione" value={filters.season} options={SEASONS.map((s) => ({ value: s, label: SEASON_LABELS[s] }))} />
        <Select name="status" labelText="Stato" value={filters.status} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
        <Select name="tag" labelText="Tag" value={filters.tag} options={tags.map((t) => ({ value: t, label: t }))} />
        <div className="space-y-1">
          <Label htmlFor="f-studio">Studio</Label>
          <Input id="f-studio" name="studio" defaultValue={filters.studio ?? ""} placeholder="Es. Madhouse" />
        </div>
        <Select
          name="sort"
          labelText="Ordinamento"
          value={filters.sort}
          anyLabel="Predefinito"
          options={SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
        />
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Generi</legend>
        <div className="flex flex-wrap gap-2">
          {genres.map((g) => (
            <label key={g} className="cursor-pointer rounded-full border px-3 py-1 text-xs has-checked:bg-primary has-checked:text-primary-foreground">
              <input type="checkbox" name="genre" value={g} defaultChecked={selected.has(g)} className="sr-only" />
              {g}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-2">
        <Button type="submit">Cerca</Button>
        <Button asChild variant="ghost">
          <Link href="/search">Pulisci</Link>
        </Button>
      </div>
    </form>
  );
}
