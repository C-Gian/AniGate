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
    averageScore
    genres
    nextAiringEpisode { episode airingAt }
  }
`;

export const SEARCH = /* GraphQL */ `
  query Search($page: Int, $search: String, $genre: String, $seasonYear: Int, $season: MediaSeason,
    $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
    Page(page: $page, perPage: 24) {
      pageInfo { currentPage hasNextPage }
      media(type: ANIME, isAdult: false, search: $search, genre: $genre, seasonYear: $seasonYear,
        season: $season, format: $format, status: $status, sort: $sort) { ...Card }
    }
  }
  ${CARD}
`;

export const LIST = /* GraphQL */ `
  query List($sort: [MediaSort], $season: MediaSeason, $seasonYear: Int) {
    Page(page: 1, perPage: 12) {
      media(type: ANIME, isAdult: false, sort: $sort, season: $season, seasonYear: $seasonYear) { ...Card }
    }
  }
  ${CARD}
`;

export const UPCOMING = /* GraphQL */ `
  query Upcoming($from: Int, $to: Int) {
    Page(page: 1, perPage: 24) {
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

export const DETAIL = /* GraphQL */ `
  query Detail($id: Int) {
    Media(id: $id, type: ANIME) {
      ...Card
      bannerImage
      description(asHtml: false)
      duration
      startDate { year month day }
      studios(isMain: true) { nodes { name } }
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
