import { z } from "zod";
import { ANIZIP_BASE_URL, TOTALLY } from "@/config/totally";
import { TOTALLY_OVERRIDES, type TotallyOverride } from "@/config/totally-overrides";
import { getAnimeTitles, getFranchise, type AnimeTitles } from "../anilist/api";
import { kvDelete, kvEntries, kvGet, kvSet } from "../cache";
import { fetchJson, UpstreamError } from "../http";
import { getMediaByAnilistId } from "../media";
import { DAY } from "../time";
import { catalogSeason, catalogSeasons, searchCatalog } from "./api";
import type { Caller, CatalogPriority } from "./client";
import type { CatalogEpisode, CatalogSearchItem } from "./schemas";

/**
 * Traduttore AniList ↔ To:Tally (task 013, blocco D). To:Tally identifica gli
 * anime con TMDB (`tv:<id>` / `movie:<id>`) e gli episodi con un `trackingId`;
 * AniGate con l'id AniList e il numero di episodio. AniZip dà l'id TMDB e le
 * date di uscita degli episodi AniList, numerati come TVDB (non TMDB): la
 * corrispondenza degli episodi si fa con le date.
 */

export type MappedEpisode = { anilist: number; season: number; episode: number; trackingId: string };
export type MappingStatus = "green" | "yellow" | "red";
/** Motivo del semaforo (tradotto nella pagina "Titoli da collegare"). */
export type MappingReason = "noTmdb" | "movie" | "notAired" | "allMatched" | "partial" | "noneMatched" | "override";
/**
 * Da dove viene il collegamento (task 015), nell'ordine in cui si prova:
 * collegamento manuale dell'utente, override, AniZip, ripiego sulla prima
 * stagione (prequel), ricerca nel catalogo To:Tally; "none" = nessuno.
 */
export type MappingSource = "manual" | "override" | "anizip" | "prequel" | "search" | "none";

export type Mapping = {
  anilistId: number;
  kind: "tv" | "movie" | "none";
  externalId: string | null;
  episodes: MappedEpisode[];
  unmatched: number[];
  status: MappingStatus;
  reason: MappingReason;
  /** Assente nelle traduzioni calcolate prima del task 015. */
  source?: MappingSource;
  /** Ripiego prequel: id AniList della stagione che ha dato l'ID TMDB. */
  sourceId?: number;
};

/** Episodio AniList secondo AniZip: numero, data di uscita (YYYY-MM-DD) e stagione TVDB. */
export type AniListEpisode = { n: number; airDate: string | null; tvdbSeason: number | null };
/** Episodio TMDB del catalogo To:Tally. */
export type TmdbEpisode = { season: number; episode: number; trackingId: string; airDate: string | null };

const dayNumber = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
};

/** Data YYYY-MM-DD di un episodio del catalogo; null senza mese o giorno. */
export function tmdbAirDate(ep: Pick<CatalogEpisode, "airDate">): string | null {
  const a = ep.airDate;
  if (!a || !a.month || !a.day) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${a.year}-${p(a.month)}-${p(a.day)}`;
}

/**
 * Abbinamento per data (blocco D, punto 3). Per ogni episodio AniList con data,
 * in ordine di numero: candidati TMDB non ancora usati a ±1 giorno; vince il più
 * vicino e, a pari distanza, quello con numero più basso (così due episodi
 * nello stesso giorno si abbinano in ordine). Nessun candidato → `unmatched`.
 * Mai due abbinamenti sullo stesso episodio TMDB (`used`, condiviso tra stagioni).
 */
export function matchByDate(
  anilist: AniListEpisode[],
  tmdb: TmdbEpisode[],
  used: Set<string> = new Set(),
): { matched: MappedEpisode[]; unmatched: number[] } {
  const matched: MappedEpisode[] = [];
  const unmatched: number[] = [];
  const dated = tmdb.filter((t) => t.airDate !== null).map((t) => ({ ...t, day: dayNumber(t.airDate as string) }));
  for (const ep of [...anilist].filter((e) => e.airDate !== null).sort((a, b) => a.n - b.n)) {
    const day = dayNumber(ep.airDate as string);
    const best = dated
      .filter((t) => !used.has(t.trackingId) && Math.abs(t.day - day) <= 1)
      .sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day) || a.season - b.season || a.episode - b.episode)[0];
    if (!best) {
      unmatched.push(ep.n);
      continue;
    }
    used.add(best.trackingId);
    matched.push({ anilist: ep.n, season: best.season, episode: best.episode, trackingId: best.trackingId });
  }
  return { matched, unmatched };
}

export type AniZipInfo = { tmdbId: number | null; type: string | null; episodes: AniListEpisode[] };

export type MappingDeps = {
  aniZip: (anilistId: number) => Promise<AniZipInfo>;
  /** Collegamento manuale dell'utente (`tmdbLink.<anilistId>`), se c'è (task 015, punto 2c). */
  manual?: string | null;
  /** Prequel TV/TV_SHORT/ONA della catena, dal più vicino alla prima stagione (task 015, punto 2.4). */
  prequels?: (anilistId: number) => Promise<number[]>;
  /** Ricerca nel catalogo To:Tally: `externalId` se c'è esattamente un risultato valido (task 015, punto 2.5). */
  search?: (anilistId: number) => Promise<string | null>;
  /** Stagioni regolari e speciali della serie TMDB. */
  seasons: (tvId: number) => Promise<{ number: number; isSpecial?: boolean | null }[]>;
  season: (tvId: number, season: number) => Promise<TmdbEpisode[]>;
  override?: (anilistId: number) => TotallyOverride | undefined;
  /** Oggi (YYYY-MM-DD): gli episodi con data futura non sono ancora usciti. */
  today?: string;
};

const statusOf = (matched: number, aired: number): MappingStatus => (matched === aired ? "green" : matched > 0 ? "yellow" : "red");

/** Distanza in giorni tra due date YYYY-MM-DD. */
const daysBetween = (a: string, b: string) => Math.abs(dayNumber(a) - dayNumber(b));

/** Buchi in coda: episodi TMDB liberi entro questi giorni dalla data AniList (task 015, punto 3). */
export const TAIL_FILL_MAX_DAYS = 7;

/**
 * Dopo l'abbinamento per data (task 015, punto 3), funzione pura:
 * - **buchi tra due ancore**: AniList `a+1…b-1` non abbinati, `a → e` e
 *   `b → f` nella stessa stagione TMDB, `b - a == f - e` ed episodi TMDB
 *   `e+1…f-1` tutti liberi: si abbinano in ordine (es. un episodio spostato
 *   di qualche giorno tra due episodi abbinati);
 * - **coda**: dopo l'ultimo abbinato `a → e`, se la stagione ha abbastanza
 *   episodi liberi `e+1…`, si abbinano in ordine solo quelli con la data
 *   entro 7 giorni (ci si ferma al primo che non lo è).
 * Gli altri buchi restano non abbinati.
 */
export function fillGaps(aired: AniListEpisode[], matched: MappedEpisode[], tmdb: TmdbEpisode[], used: Set<string>): MappedEpisode[] {
  const out = [...matched].sort((x, y) => x.anilist - y.anilist);
  const done = new Set(out.map((m) => m.anilist));
  const airedByN = new Map(aired.map((e) => [e.n, e]));
  const tmdbAt = (season: number, episode: number) => tmdb.find((t) => t.season === season && t.episode === episode);
  const free = (t: TmdbEpisode | undefined): t is TmdbEpisode => t !== undefined && !used.has(t.trackingId);
  const added: MappedEpisode[] = [];
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i];
    const b = out[i + 1];
    const gap = b.anilist - a.anilist;
    if (gap <= 1 || a.season !== b.season || b.episode - a.episode !== gap) continue;
    const pairs: [number, TmdbEpisode][] = [];
    for (let k = 1; k < gap; k++) {
      const t = tmdbAt(a.season, a.episode + k);
      if (!airedByN.has(a.anilist + k) || done.has(a.anilist + k) || !free(t)) break;
      pairs.push([a.anilist + k, t]);
    }
    if (pairs.length !== gap - 1) continue;
    for (const [n, t] of pairs) {
      used.add(t.trackingId);
      added.push({ anilist: n, season: t.season, episode: t.episode, trackingId: t.trackingId });
    }
  }
  const last = out.at(-1);
  if (last) {
    const tail = aired.filter((e) => e.n > last.anilist && !done.has(e.n)).sort((x, y) => x.n - y.n);
    const targets = tail.map((e) => tmdbAt(last.season, last.episode + (e.n - last.anilist)));
    if (tail.length > 0 && targets.every(free)) {
      for (const [k, e] of tail.entries()) {
        const t = targets[k] as TmdbEpisode;
        if (!e.airDate || !t.airDate || daysBetween(e.airDate, t.airDate) > TAIL_FILL_MAX_DAYS) break;
        used.add(t.trackingId);
        added.push({ anilist: e.n, season: t.season, episode: t.episode, trackingId: t.trackingId });
      }
    }
  }
  return [...out, ...added].sort((x, y) => x.anilist - y.anilist);
}

const externalOf = (tmdbId: number, type: string | null) => `${(type ?? "").toUpperCase() === "MOVIE" ? "movie" : "tv"}:${tmdbId}`;

/**
 * Abbinamento degli episodi su una serie TMDB: per data, prima la stagione
 * TVDB più frequente e poi le altre stagioni regolari (mai la 0 né gli
 * speciali); poi i buchi (`fillGaps`).
 */
async function matchTv(base: Omit<Mapping, "kind" | "status" | "reason">, info: AniZipInfo, deps: MappingDeps, tvId: number, today: string): Promise<Mapping> {
  // Episodi senza data o con data futura: non ancora usciti, non contano.
  const aired = info.episodes.filter((e) => e.airDate !== null && e.airDate <= today);
  if (aired.length === 0) return { ...base, kind: "tv", status: "green", reason: "notAired" };
  // Stagione TVDB più frequente tra gli episodi AniList: si prova prima la stagione TMDB con lo stesso numero.
  const counts = new Map<number, number>();
  for (const e of aired) if (e.tvdbSeason !== null) counts.set(e.tvdbSeason, (counts.get(e.tvdbSeason) ?? 0) + 1);
  const tvdbSeason = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  const regular = (await deps.seasons(tvId)).filter((s) => s.number > 0 && !s.isSpecial).map((s) => s.number);
  const order = [...regular.filter((n) => n === tvdbSeason), ...regular.filter((n) => n !== tvdbSeason).sort((a, b) => a - b)];

  const used = new Set<string>();
  let episodes: MappedEpisode[] = [];
  const loaded: TmdbEpisode[] = [];
  let pending = aired;
  for (const season of order) {
    if (pending.length === 0) break;
    const eps = await deps.season(tvId, season);
    loaded.push(...eps);
    const result = matchByDate(pending, eps, used);
    episodes.push(...result.matched);
    pending = pending.filter((e) => result.unmatched.includes(e.n));
  }
  if (pending.length > 0 && episodes.length > 0) episodes = fillGaps(aired, episodes, loaded, used);
  const matchedSet = new Set(episodes.map((e) => e.anilist));
  const status = statusOf(episodes.length, aired.length);
  return {
    ...base,
    kind: "tv",
    episodes,
    unmatched: aired.filter((e) => !matchedSet.has(e.n)).map((e) => e.n).sort((a, b) => a - b),
    status,
    reason: status === "green" ? "allMatched" : status === "yellow" ? "partial" : "noneMatched",
  };
}

/**
 * Calcolo della traduzione di un titolo AniList (senza cache). Task 015: il
 * primo collegamento che si trova vince, in quest'ordine: manuale, override,
 * AniZip, ripiego sulla prima stagione (l'ID TMDB di un prequel; vale solo se
 * almeno un episodio si abbina per data), ricerca nel catalogo To:Tally.
 */
export async function computeMapping(anilistId: number, deps: MappingDeps): Promise<Mapping> {
  const info = await deps.aniZip(anilistId);
  const override = deps.override?.(anilistId);
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  const empty = { episodes: [] as MappedEpisode[], unmatched: [] as number[] };

  let externalId: string | null = null;
  let source: MappingSource = "none";
  if (deps.manual) [externalId, source] = [deps.manual, "manual"];
  else if (override?.externalId) [externalId, source] = [override.externalId, "override"];
  else if (info.tmdbId) [externalId, source] = [externalOf(info.tmdbId, info.type), "anizip"];

  if (!externalId && deps.prequels) {
    for (const prequel of await deps.prequels(anilistId)) {
      const p = await deps.aniZip(prequel);
      if (!p.tmdbId) continue;
      // Il primo ID TMDB trovato risalendo è la serie: vale solo se almeno un episodio si abbina per data.
      const candidate = externalOf(p.tmdbId, p.type);
      if (candidate.startsWith("tv:")) {
        const m = await matchTv({ anilistId, externalId: candidate, ...empty, source: "prequel", sourceId: prequel }, info, deps, Number(candidate.slice(3)), today);
        if (m.episodes.length > 0) return m;
      }
      break;
    }
  }
  if (!externalId && deps.search) {
    const found = await deps.search(anilistId);
    if (found) [externalId, source] = [found, "search"];
  }

  const base = { anilistId, externalId, ...empty, source };
  if (!externalId) return { ...base, kind: "none", status: "red", reason: "noTmdb" };
  if (externalId.startsWith("movie:")) return { ...base, kind: "movie", status: "green", reason: "movie" };
  const tvId = Number(externalId.slice(3));

  if (override && source === "override") {
    const aired = info.episodes.filter((e) => e.airDate !== null && e.airDate <= today);
    if (aired.length === 0) return { ...base, kind: "tv", status: "green", reason: "notAired" };
    const eps = await deps.season(tvId, override.season);
    const episodes: MappedEpisode[] = [];
    const unmatched: number[] = [];
    for (const a of aired.sort((x, y) => x.n - y.n)) {
      const t = eps.find((e) => e.episode === override.firstEpisode + a.n - 1);
      if (t) episodes.push({ anilist: a.n, season: t.season, episode: t.episode, trackingId: t.trackingId });
      else unmatched.push(a.n);
    }
    return { ...base, kind: "tv", episodes, unmatched, status: statusOf(episodes.length, aired.length), reason: "override" };
  }
  return matchTv(base, info, deps, tvId, today);
}

// --- Dipendenze reali, con cache ----------------------------------------------------

const AniZipEpisodeSchema = z.object({
  airDate: z.string().nullish(),
  seasonNumber: z.number().int().nullish(),
});
const AniZipSchema = z.object({
  mappings: z
    .object({
      anilist_id: z.coerce.number().int().nullish(),
      themoviedb_id: z.union([z.number(), z.string()]).nullish(),
      type: z.string().nullish(),
    })
    .nullish(),
  episodes: z.record(z.string(), z.unknown()).nullish(),
});

const ANIZIP_TTL_MS = 7 * DAY;
const SEASON_TTL_MS = 12 * 60 * 60_000;

function toInfo(data: z.infer<typeof AniZipSchema>): AniZipInfo {
  const raw = data.mappings?.themoviedb_id;
  const tmdbId = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  const episodes: AniListEpisode[] = [];
  for (const [key, value] of Object.entries(data.episodes ?? {})) {
    if (!/^\d+$/.test(key)) continue; // speciali ("S1"...) esclusi
    const ep = AniZipEpisodeSchema.safeParse(value);
    if (!ep.success) continue;
    const airDate = ep.data.airDate && /^\d{4}-\d{2}-\d{2}/.test(ep.data.airDate) ? ep.data.airDate.slice(0, 10) : null;
    episodes.push({ n: Number(key), airDate, tvdbSeason: ep.data.seasonNumber ?? null });
  }
  return { tmdbId: Number.isInteger(tmdbId) && (tmdbId as number) > 0 ? tmdbId : null, type: data.mappings?.type ?? null, episodes };
}

/** AniZip non conosce l'id (404): risultato negativo valido, in cache come gli altri (task 014). */
const isNotFound = (error: unknown) => error instanceof UpstreamError && error.status === 404;

/**
 * AniZip per id AniList (cache 7 giorni). Task 014: anche il 404 ("AniZip non
 * conosce questo titolo") va in cache, come titolo senza TMDB; gli errori di
 * rete, i 5xx e i 429 mai.
 */
export async function aniZipFor(anilistId: number): Promise<AniZipInfo> {
  const key = `totally:anizip:${anilistId}`;
  const cached = kvGet<AniZipInfo>(key);
  if (cached) return cached;
  let info: AniZipInfo;
  try {
    info = toInfo(await fetchJson(`${ANIZIP_BASE_URL}/mappings?anilist_id=${anilistId}`, AniZipSchema, { timeoutMs: TOTALLY.aniZipTimeoutMs }));
  } catch (error) {
    if (!isNotFound(error)) throw error;
    info = { tmdbId: null, type: null, episodes: [] };
  }
  kvSet(key, info, ANIZIP_TTL_MS);
  return info;
}

/** Stagioni della serie TMDB dal catalogo (cache 12 h). */
async function seasonsOf(caller: Caller, tvId: number, priority: CatalogPriority) {
  const key = `totally:seasons:${tvId}`;
  const cached = kvGet<{ number: number; isSpecial: boolean | null }[]>(key);
  if (cached) return cached;
  const value = (await catalogSeasons(caller, tvId, priority)).map((s) => ({ number: s.number, isSpecial: s.isSpecial ?? null }));
  kvSet(key, value, SEASON_TTL_MS);
  return value;
}

/** Episodi regolari di una stagione TMDB dal catalogo (cache 12 h). */
async function seasonEpisodes(caller: Caller, tvId: number, season: number, priority: CatalogPriority): Promise<TmdbEpisode[]> {
  const key = `totally:season:${tvId}:${season}`;
  const cached = kvGet<TmdbEpisode[]>(key);
  if (cached) return cached;
  const value = (await catalogSeason(caller, tvId, season, priority))
    .filter((e) => !e.isSpecial && e.seasonNumber > 0)
    .map((e) => ({ season: e.seasonNumber, episode: e.episodeNumber, trackingId: e.trackingId, airDate: tmdbAirDate(e) }));
  kvSet(key, value, SEASON_TTL_MS);
  return value;
}

/**
 * Ultimo episodio regolare già uscito di una serie, nella stagione più alta
 * che ne ha (task 015, punto 1: per togliergli la spunta e lasciare
 * Completed). Null se non si trova.
 */
export async function lastAiredRegularEpisode(caller: Caller, tvId: number, today = new Date().toISOString().slice(0, 10)): Promise<string | null> {
  const regular = (await seasonsOf(caller, tvId, "user")).filter((x) => x.number > 0 && !x.isSpecial).map((x) => x.number).sort((a, b) => b - a);
  for (const season of regular) {
    const aired = (await seasonEpisodes(caller, tvId, season, "user")).filter((e) => e.airDate !== null && e.airDate <= today).sort((a, b) => b.episode - a.episode);
    if (aired[0]) return aired[0].trackingId;
  }
  return null;
}

const PREQUEL_FORMATS = new Set(["TV", "TV_SHORT", "ONA"]);

/**
 * Prequel della catena "Seasons & related" (task 015, punto 2.4): solo
 * TV/TV_SHORT/ONA della catena prequel/sequel usciti prima del titolo, dal più
 * vicino alla prima stagione.
 */
async function prequelsOf(anilistId: number): Promise<number[]> {
  const chain = await getFranchise(anilistId);
  const current = chain.find((i) => i.current);
  const start = current?.startDate ?? null;
  if (!start) return [];
  return chain
    .filter((i) => !i.current && i.inChain && PREQUEL_FORMATS.has(i.format ?? "") && i.startDate !== null && i.startDate < start)
    .sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))
    .map((i) => i.anilistId);
}

/** Titolo normalizzato per il confronto: minuscole, senza punteggiatura, simboli e spazi. */
export const normalizeTitle = (t: string) => t.normalize("NFKC").toLocaleLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");

/**
 * Risultati validi di una ricerca nel catalogo (task 015, punto 2.5): anno di
 * inizio uguale (±1) a quello AniList e titolo uguale, normalizzato, a uno
 * dei titoli AniList (romaji, inglese, nativo).
 */
export function validSearchResults(items: CatalogSearchItem[], titles: AnimeTitles): string[] {
  const wanted = new Set([titles.romaji, titles.english, titles.native].filter((t): t is string => !!t).map(normalizeTitle).filter(Boolean));
  const ids = items
    .filter((i) => i.startDate?.year && titles.year && Math.abs(i.startDate.year - titles.year) <= 1)
    .filter((i) => [i.title, i.alternativeTitle, i.originalTitle].some((t) => !!t && wanted.has(normalizeTitle(t))))
    .map((i) => i.externalId)
    .filter((id) => EXTERNAL_ID.test(id));
  return [...new Set(ids)];
}

/** Ricerca nel catalogo con il titolo romaji, poi inglese, poi nativo: vale solo un risultato valido unico. */
async function searchLink(caller: Caller, anilistId: number): Promise<string | null> {
  const titles = await getAnimeTitles(anilistId);
  if (!titles) return null;
  for (const query of [...new Set([titles.romaji, titles.english, titles.native].filter((t): t is string => !!t?.trim()))]) {
    const valid = validSearchResults(await searchCatalog(caller, query, "user"), titles);
    if (valid.length === 1) return valid[0];
    if (valid.length > 1) return null;
  }
  return null;
}

function realDeps(caller: Caller, priority: CatalogPriority, manual: string | null | undefined): MappingDeps {
  return {
    aniZip: aniZipFor,
    manual,
    seasons: (tvId) => seasonsOf(caller, tvId, priority),
    season: (tvId, season) => seasonEpisodes(caller, tvId, season, priority),
    override: (id) => TOTALLY_OVERRIDES[id],
    prequels: prequelsOf,
    // La ricerca passa sempre dalla coda "user" (task 015).
    search: (id) => searchLink(caller, id),
  };
}

const SOURCE_LOG: Record<MappingSource, string> = { manual: "manuale", override: "override", anizip: "AniZip", prequel: "ripiego prequel", search: "ricerca", none: "nessuna" };

type Inflight = { __anigateTotallyMaps?: Map<number, Promise<Mapping>> };
const inflight = () => ((globalThis as typeof globalThis & Inflight).__anigateTotallyMaps ??= new Map());

export const mappingKey = (anilistId: number) => `totally:map:${anilistId}`;

/**
 * Traduzioni già in cache con episodi usciti non abbinati (task 015, punto 4:
 * "Titoli da collegare"). Solo `kv_cache`, nessun calcolo.
 */
export function cachedUnmatched(): Mapping[] {
  return kvEntries<Mapping>("totally:map:")
    .map((e) => e.value)
    .filter((m) => m.kind === "tv" && Array.isArray(m.unmatched) && m.unmatched.length > 0);
}

/** Traduzione già in cache (senza rete), se c'è. */
export function cachedMapping(anilistId: number): Mapping | undefined {
  return kvGet<Mapping>(mappingKey(anilistId));
}

/**
 * Traduzione in cache ancora valida (task 015): le negative di prima del task
 * 015 (senza `source`) si ricalcolano con le fonti nuove; con il collegamento
 * manuale noto (`manual` diverso da undefined) deve corrispondere.
 */
function isCurrent(m: Mapping, manual: string | null | undefined): boolean {
  if (m.kind === "none" && !m.source) return false;
  if (manual === undefined) return true;
  return manual ? m.source === "manual" && m.externalId === manual : m.source !== "manual";
}

/**
 * Traduzione di un titolo, in `kv_cache` (`totally:map:<anilistId>`, nel file
 * SQLite: sopravvive ai riavvii): 7 giorni se l'anime è finito o non ha TMDB
 * (negativo valido, task 014), 12 ore se in corso (o non noto). Errori mai in
 * cache. Richieste uguali in contemporanea fanno un solo calcolo.
 *
 * `priority` (task 014): "user" (default) per le scritture e il titolo aperto,
 * che passano davanti; "lazy" per i calcoli chiesti a gruppi dalle pagine a
 * elenco (al massimo 30 richieste al minuto al catalogo).
 */
export async function getMapping(
  caller: Caller,
  anilistId: number,
  options: { refresh?: boolean; priority?: CatalogPriority; manual?: string | null } = {},
): Promise<Mapping> {
  if (!options.refresh) {
    const cached = cachedMapping(anilistId);
    if (cached && isCurrent(cached, options.manual)) return cached;
  }
  const running = inflight().get(anilistId);
  if (running) return running;
  const task = (async () => {
    if (options.refresh) kvDelete(`totally:anizip:${anilistId}`);
    const mapping = await computeMapping(anilistId, realDeps(caller, options.priority ?? "user", options.manual));
    const source = mapping.source ?? "none";
    console.warn(`[mapping] ${anilistId} → ${mapping.externalId ?? "nessun collegamento"} (fonte: ${SOURCE_LOG[source]}${mapping.sourceId ? ` ${mapping.sourceId}` : ""})`);
    const long = mapping.kind === "none" || getMediaByAnilistId(anilistId)?.status === "FINISHED";
    kvSet(mappingKey(anilistId), mapping, long ? TOTALLY.mapFinishedTtlMs : TOTALLY.mapAiringTtlMs);
    if (mapping.externalId) rememberSeason(mapping.externalId, anilistId);
    return mapping;
  })().finally(() => inflight().delete(anilistId));
  inflight().set(anilistId, task);
  return task;
}

/**
 * Titoli AniList già tradotti verso una serie TMDB (`totally:seasons-of:<externalId>`,
 * 7 giorni): si riempie solo quando un titolo viene tradotto, mai con un calcolo di massa.
 */
const seasonsOfKey = (externalId: string) => `totally:seasons-of:${externalId}`;

function rememberSeason(externalId: string, anilistId: number): void {
  const ids = kvGet<number[]>(seasonsOfKey(externalId)) ?? [];
  if (!ids.includes(anilistId)) kvSet(seasonsOfKey(externalId), [...ids, anilistId], ANIZIP_TTL_MS);
}

/** Titoli AniList noti (senza rete) di una serie TMDB: quello di AniZip, poi quelli già tradotti. */
export function knownAnilistIds(externalId: string): number[] {
  const first = cachedReverse(externalId)?.anilistId;
  return [...new Set([...(first ? [first] : []), ...(kvGet<number[]>(seasonsOfKey(externalId)) ?? [])])];
}

// --- Al contrario: To:Tally → AniList ---------------------------------------------

const reverseKey = (externalId: string) => `totally:rev:${externalId}`;
const ReverseSchema = z.object({ anilistId: z.number().int().positive().nullable() });
type Reverse = z.infer<typeof ReverseSchema>;

/**
 * Titolo AniList di una voce della libreria già in cache (senza rete).
 * `{ anilistId: null }` = negativo valido (AniZip non lo conosce);
 * `undefined` = mai calcolato. Le voci di prima del task 014 (altra forma) non valgono.
 */
export function cachedReverse(externalId: string): Reverse | undefined {
  const parsed = ReverseSchema.safeParse(kvGet<unknown>(reverseKey(externalId)));
  if (!parsed.success) return undefined;
  return parsed.data.anilistId === null ? { anilistId: linkedAnilistId(externalId) } : parsed.data;
}

/**
 * Task 015: se AniZip non conosce la serie, il primo titolo AniList già
 * tradotto verso di essa (collegamento manuale, ripiego prequel, ricerca),
 * dall'indice locale `totally:seasons-of`; null se non ce n'è.
 */
function linkedAnilistId(externalId: string): number | null {
  return kvGet<number[]>(seasonsOfKey(externalId))?.[0] ?? null;
}

type ReverseInflight = { __anigateTotallyRev?: Map<string, Promise<number | null>> };
const reverseInflight = () => ((globalThis as typeof globalThis & ReverseInflight).__anigateTotallyRev ??= new Map());

/** `tv:<id>` o `movie:<id>` di TMDB. */
export const EXTERNAL_ID = /^(tv|movie):[1-9]\d{0,9}$/;

/**
 * Titolo AniList di una voce della libreria (task 014): AniZip
 * `?themoviedb_id=` dà una sola voce AniList, di solito la prima stagione.
 * In `kv_cache` (`totally:rev:<externalId>`) per 7 giorni, anche il negativo
 * (404 di AniZip o nessun AniList); errori di rete, 5xx e 429 mai. Si calcola
 * solo per un titolo mostrato o aperto, mai per tutta la libreria.
 */
export function reverseAnilist(externalId: string, options: { refresh?: boolean } = {}): Promise<number | null> {
  if (options.refresh) kvDelete(reverseKey(externalId));
  const cached = cachedReverse(externalId);
  if (cached) return Promise.resolve(cached.anilistId);
  const running = reverseInflight().get(externalId);
  if (running) return running;
  const task = (async () => {
    let anilistId: number | null = null;
    if (EXTERNAL_ID.test(externalId)) {
      try {
        const data = await fetchJson(`${ANIZIP_BASE_URL}/mappings?themoviedb_id=${externalId.split(":")[1]}`, AniZipSchema, {
          timeoutMs: TOTALLY.aniZipTimeoutMs,
        });
        const id = data.mappings?.anilist_id;
        anilistId = id && id > 0 ? id : null;
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    }
    kvSet(reverseKey(externalId), { anilistId }, ANIZIP_TTL_MS);
    return anilistId ?? linkedAnilistId(externalId);
  })().finally(() => reverseInflight().delete(externalId));
  reverseInflight().set(externalId, task);
  return task;
}
