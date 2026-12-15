import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FORMATS, SEASONS, STATUSES, type SearchFilters } from "@/server/anilist/types";
import { FORMAT_LABELS, SEASON_LABELS, STATUS_LABELS } from "@/lib/labels";

const selectClass = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

function Select({
  name,
  labelText,
  value,
  options,
}: {
  name: string;
  labelText: string;
  value: string | undefined;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`f-${name}`}>{labelText}</Label>
      <select id={`f-${name}`} name={name} defaultValue={value ?? ""} className={selectClass}>
        <option value="">Tutti</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Form GET: i filtri finiscono nell'URL, nessuno stato client. */
export function SearchForm({ filters, genres, years }: { filters: SearchFilters; genres: string[]; years: number[] }) {
  return (
    <form action="/search" method="get" role="search" className="grid grid-cols-2 gap-3 md:grid-cols-7">
      <div className="col-span-2 space-y-1">
        <Label htmlFor="f-q">Titolo</Label>
        <Input id="f-q" name="q" type="search" defaultValue={filters.q ?? ""} placeholder="Cerca un anime…" />
      </div>
      <Select name="genre" labelText="Genere" value={filters.genre} options={genres.map((g) => ({ value: g, label: g }))} />
      <Select name="year" labelText="Anno" value={filters.year?.toString()} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
      <Select name="season" labelText="Stagione" value={filters.season} options={SEASONS.map((s) => ({ value: s, label: SEASON_LABELS[s] }))} />
      <Select name="format" labelText="Formato" value={filters.format} options={FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))} />
      <Select name="status" labelText="Stato" value={filters.status} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
      <div className="col-span-2 flex items-end md:col-span-7">
        <Button type="submit">Cerca</Button>
      </div>
    </form>
  );
}
