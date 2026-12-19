/** Numero di episodi usciti secondo AniList, se il calendario pone un limite. */
export function airedEpisodeCount(status: string | null, nextEpisode: number | null): number | null {
  if (status === "NOT_YET_RELEASED") return 0;
  return status === "RELEASING" && nextEpisode !== null ? Math.max(0, nextEpisode - 1) : null;
}

export function hasAired(episode: number, airedCount: number | null): boolean {
  return airedCount === null || episode <= airedCount;
}
