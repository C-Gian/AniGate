/** Query GraphQL AniList. Cambiare il testo di una query invalida la cache. */

const CARD = /* GraphQL */ `
  fragment Card on Media {
    id
    isAdult
    title { romaji english }
    coverImage { large extraLarge }
    format
    status
    episodes
    season
    seasonYear
    startDate { year month day }
    averageScore
    genres
    nextAiringEpisode { episode airingAt }
  }
`;

/** Ricerca (task 006): generi multipli, tag, ordinamento; pagine da 24. */
export const SEARCH = /* GraphQL */ `
  query Search($page: Int, $search: String, $genres: [String], $tags: [String], $seasonYear: Int,
    $season: MediaSeason, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
    Page(page: $page, perPage: 24) {
      pageInfo { currentPage hasNextPage }
      media(type: ANIME, isAdult: false, search: $search, genre_in: $genres, tag_in: $tags,
        seasonYear: $seasonYear, season: $season, format: $format, status: $status, sort: $sort) { ...Card }
    }
  }
  ${CARD}
`;

/**
 * Anime di uno studio (filtro studio, task 006): la ricerca anime di AniList non
 * filtra per studio, quindi con uno studio scelto si usa questo elenco.
 */
export const STUDIO_MEDIA = /* GraphQL */ `
  query StudioMedia($search: String, $page: Int, $sort: [MediaSort]) {
    Studio(search: $search) {
      name
      media(page: $page, perPage: 24, sort: $sort) {
        pageInfo { currentPage hasNextPage }
        nodes { ...Card type }
      }
    }
  }
  ${CARD}
`;

/** Quante voci per le righe, le griglie e l'hero della home. */
export const ROW_SIZE = 20;
export const GRID_SIZE = 18;
export const HERO_SIZE = 8;
/** Candidati dell'hero (task 011): restano solo quelli con un banner abbastanza largo, fino a HERO_SIZE. */
export const HERO_CANDIDATES = 24;

/** Una riga di `mediaTrends` (Top anime Oggi / Settimana): un anime in un giorno. */
const TREND_ROW = /* GraphQL */ `
  pageInfo { hasNextPage }
  mediaTrends(date_greater: $FROM, sort: [TRENDING_DESC]) {
    mediaId
    date
    trending
    media { ...Card type }
  }
`;

/**
 * Tutte le liste della home in una sola richiesta (task 008, alias GraphQL):
 * hero (trending con episodi in uscita, con banner e sinossi), trending,
 * popolari, migliori, stagionali, in arrivo e andamento giornaliero per Top
 * anime (oggi: pagina 1 dalla finestra di 2 giorni; settimana: pagine 1 e 2
 * dalla finestra di 7). Lo schedule resta a parte: TTL diverso, pagine variabili.
 */
export const HOME = /* GraphQL */ `
  query Home($season: MediaSeason, $seasonYear: Int, $dayFrom: Int, $weekFrom: Int) {
    hero: Page(page: 1, perPage: ${HERO_CANDIDATES}) {
      media(type: ANIME, isAdult: false, status: RELEASING, sort: [TRENDING_DESC]) {
        ...Card
        bannerImage
        description(asHtml: false)
      }
    }
    trending: Page(page: 1, perPage: ${ROW_SIZE}) {
      media(type: ANIME, isAdult: false, sort: [TRENDING_DESC]) { ...Card }
    }
    popular: Page(page: 1, perPage: ${GRID_SIZE}) {
      media(type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) { ...Card }
    }
    topRated: Page(page: 1, perPage: ${GRID_SIZE}) {
      media(type: ANIME, isAdult: false, sort: [SCORE_DESC]) { ...Card }
    }
    seasonal: Page(page: 1, perPage: ${GRID_SIZE}) {
      media(type: ANIME, isAdult: false, season: $season, seasonYear: $seasonYear, sort: [POPULARITY_DESC]) { ...Card }
    }
    comingSoon: Page(page: 1, perPage: ${ROW_SIZE}) {
      media(type: ANIME, isAdult: false, status: NOT_YET_RELEASED, sort: [POPULARITY_DESC]) { ...Card }
    }
    trendsDay: Page(page: 1, perPage: 50) { ${TREND_ROW.replace("$FROM", "$dayFrom")} }
    trendsWeek1: Page(page: 1, perPage: 50) { ${TREND_ROW.replace("$FROM", "$weekFrom")} }
    trendsWeek2: Page(page: 2, perPage: 50) { ${TREND_ROW.replace("$FROM", "$weekFrom")} }
  }
  ${CARD}
`;

/** Episodi in uscita in una finestra di tempo (schedule della home), a pagine da 50. */
export const SCHEDULE = /* GraphQL */ `
  query Schedule($from: Int, $to: Int, $page: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
        episode
        airingAt
        media { ...Card popularity }
      }
    }
  }
  ${CARD}
`;

export const AIRED_FOR_MEDIA = /* GraphQL */ `
  query AiredForMedia($ids: [Int], $from: Int, $to: Int) {
    Page(page: 1, perPage: 50) {
      airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
        episode
        airingAt
        mediaId
      }
    }
  }
`;

/** Ultima uscita effettiva per un titolo senza conteggio nel dettaglio. */
export const LATEST_AIRED_EPISODE = /* GraphQL */ `
  query LatestAiredEpisode($id: Int!, $before: Int!) {
    Page(page: 1, perPage: 1) {
      airingSchedules(mediaId: $id, airingAt_lesser: $before, sort: TIME_DESC) {
        episode
        airingAt
        mediaId
      }
    }
  }
`;

/** Dati AniList di più anime già noti (formato e punteggio della watchlist mancanti). */
export const MEDIA_BY_IDS = /* GraphQL */ `
  query MediaByIds($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) { ...Card }
    }
  }
  ${CARD}
`;

/** Durata degli episodi (minuti) di più anime: stima dei minuti nell'activity calendar (task 011). */
export const DURATIONS = /* GraphQL */ `
  query Durations($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) { id duration }
    }
  }
`;

/**
 * Immagini delle card di "Continua a guardare": banner e copertina grande
 * per più anime in una richiesta. Mai le miniature di `streamingEpisodes`.
 */
export const CONTINUE_ART = /* GraphQL */ `
  query ContinueArt($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) { id bannerImage coverImage { extraLarge } }
    }
  }
`;

/** Titoli in tutte le forme e anno di inizio (task 015: ricerca nel catalogo To:Tally). */
export const TITLES = /* GraphQL */ `
  query Titles($id: Int) {
    Media(id: $id, type: ANIME) { id title { romaji english native } synonyms startDate { year } seasonYear }
  }
`;

export const DETAIL = /* GraphQL */ `
  query Detail($id: Int) {
    Media(id: $id, type: ANIME) {
      ...Card
      bannerImage
      description(asHtml: false)
      duration
      favourites
      studios(isMain: true) { nodes { name } }
      streamingEpisodes { title }
      relations { edges { relationType node { ...Card type } } }
      recommendations(perPage: 12, sort: RATING_DESC) { nodes { mediaRecommendation { ...Card } } }
    }
  }
  ${CARD}
`;

/**
 * "Stagioni e correlati" (task 009): dati minimi per i riquadri (formato, anno,
 * titolo per il tooltip), senza copertine. Una richiesta legge le relazioni di
 * più titoli insieme (`id_in`) e anche quelle dei loro vicini: AniList risolve
 * le relazioni annidate fino a due livelli, quindi ogni richiesta avanza di due
 * passi lungo la catena prequel/sequel.
 */
const REL = /* GraphQL */ `
  fragment Rel on Media {
    id
    type
    isAdult
    format
    title { romaji english }
    startDate { year month day }
    seasonYear
  }
`;

export const RELATIONS = /* GraphQL */ `
  query Relations($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) {
        ...Rel
        relations { edges { relationType node { ...Rel relations { edges { relationType node { ...Rel } } } } } }
      }
    }
  }
  ${REL}
`;

export const GENRES = /* GraphQL */ `
  query Genres {
    GenreCollection
  }
`;

export const TAGS = /* GraphQL */ `
  query Tags {
    MediaTagCollection { name category isAdult }
  }
`;
