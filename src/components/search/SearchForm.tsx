import { Check, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { FORMATS, SEASONS, SORTS, STATUSES, type SearchFilters } from "@/server/anilist/types";
import { FORMAT_LABELS, SEASON_LABELS, SORT_LABELS, STATUS_LABELS } from "@/lib/labels";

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
    <div className="space-y-1.5">
      <Label htmlFor={`f-${name}`}>{labelText}</Label>
      <NativeSelect id={`f-${name}`} name={name} defaultValue={value ?? ""} className={value ? undefined : "text-ink-muted"}>
        <option value="">{anyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/**
 * Filtri della ricerca (task 006, aspetto task 007): form GET, quindi lo stato
 * è tutto nell'URL (pagina condivisibile, tasto indietro). `next/form` (task
 * 008): navigazione client, header e layout restano, niente ricarica completa. Riga di campi,
 * generi come chip multipli (selezionati in accento con la spunta).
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
    <Form action="/search" aria-label="Filtri" className="space-y-5">
      {filters.letter && <input type="hidden" name="letter" value={filters.letter} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-9">
        <div className="col-span-2 space-y-1.5">
          <Label htmlFor="f-q">Testo</Label>
          <span className="relative block">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
            <Input id="f-q" name="q" type="search" defaultValue={filters.q ?? ""} placeholder="Titolo…" className="pl-9" />
          </span>
        </div>
        <Select name="format" labelText="Formato" value={filters.format} options={FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))} />
        <Select name="year" labelText="Anno" value={filters.year?.toString()} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
        <Select name="season" labelText="Stagione" value={filters.season} options={SEASONS.map((s) => ({ value: s, label: SEASON_LABELS[s] }))} />
        <Select name="status" labelText="Stato" value={filters.status} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
        <Select name="tag" labelText="Tag" value={filters.tag} options={tags.map((t) => ({ value: t, label: t }))} />
        <div className="space-y-1.5">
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
      <fieldset className="space-y-2">
        <legend className="mb-2 text-caption font-semibold text-ink-muted">Generi</legend>
        <div className="flex gap-2 overflow-x-auto scrollbar-none sm:flex-wrap">
          {genres.map((g) => (
            <label
              key={g}
              className="group inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface-200 px-3.5 text-body-sm font-semibold text-ink-muted transition-colors duration-150 select-none hover:bg-surface-300 hover:text-ink has-checked:border-brand has-checked:bg-brand-soft has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
            >
              <input type="checkbox" name="genre" value={g} defaultChecked={selected.has(g)} className="peer sr-only" />
              <Check aria-hidden className="hidden size-3.5 text-brand peer-checked:block" />
              {g}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary">
          Cerca
        </Button>
        <Button asChild variant="ghost">
          <Link href="/search">Pulisci</Link>
        </Button>
      </div>
    </Form>
  );
}
