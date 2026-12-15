/** Query GraphQL AniList. Cambiare il testo di una query invalida cache e fixture. */

const CARD = /* GraphQL */ `
  fragment Card on Media {
    id
    isAdult
    title { romaji english }
    coverImage { large }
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

/** Elenchi della home (trending, stagionali, popolari, migliori, in arrivo). */
export const LIST = /* GraphQL */ `
  query List($sort: [MediaSort], $season: MediaSeason, $seasonYear: Int, $status: MediaStatus, $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(type: ANIME, isAdult: false, sort: $sort, season: $season, seasonYear: $seasonYear, status: $status) {
        ...Card
      }
    }
  }
  ${CARD}
`;

/** Hero della home: trending con episodi in uscita, con banner e sinossi. */
export const HERO = /* GraphQL */ `
  query Hero {
    Page(page: 1, perPage: 8) {
      media(type: ANIME, isAdult: false, status: RELEASING, sort: [TRENDING_DESC]) {
        ...Card
        bannerImage
        description(asHtml: false)
      }
    }
  }
  ${CARD}
`;

/** Andamento giornaliero (Top anime Oggi / Settimana): una riga per anime e giorno. */
export const TRENDS = /* GraphQL */ `
  query Trends($from: Int, $page: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      mediaTrends(date_greater: $from, sort: [TRENDING_DESC]) {
        mediaId
        date
        trending
        media { ...Card type }
      }
    }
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
        media { ...Card }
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

/** Dati AniList di più anime già noti (formato e punteggio della watchlist mancanti). */
export const MEDIA_BY_IDS = /* GraphQL */ `
  query MediaByIds($ids: [Int]) {
    Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME) { ...Card }
    }
  }
  ${CARD}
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
