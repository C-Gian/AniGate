import type { TitleState } from "@/server/watchlist";
import type { MediaCardData } from "@/server/anilist/types";
import type { WriteOutcome } from "@/server/watchlist";

export type CardHint = Pick<MediaCardData, "title" | "anilistId"> & Partial<MediaCardData>;
export type Preview = {
  mediaId: number;
  media: CardHint;
  description: string;
  list: TitleState | null;
  seasons: { number: number; count: number } | null;
  stale: string | null;
  pending?: boolean;
  outcome?: WriteOutcome;
};

/** Una cache per pagina. Anche se il pannello si chiude, letture e scritture
 * restano associate al titolo di partenza e aggiornano tutte le sue card. */
export function createPreviewStore() {
  const values = new Map<number, Preview | null>();
  const loading = new Set<number>();
  const listeners = new Set<() => void>();
  function put(id: number, value: Preview | null) {
    values.set(id, value);
    listeners.forEach((notify) => notify());
  }
  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    get: (id: number) => values.get(id),
    put,
    async load(id: number, retry = false) {
      if (loading.has(id) || (!retry && values.get(id))) return;
      loading.add(id);
      values.delete(id);
      listeners.forEach((notify) => notify());
      try {
        const response = await fetch(`/api/preview?id=${id}`, { signal: AbortSignal.timeout(17_000) });
        put(id, response.ok ? await response.json() : null);
      } catch {
        put(id, null);
      } finally {
        loading.delete(id);
      }
    },
  };
}

export type PreviewStore = ReturnType<typeof createPreviewStore>;
