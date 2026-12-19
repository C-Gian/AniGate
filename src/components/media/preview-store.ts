import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import type { MediaCardData } from "@/server/anilist/types";
import type { TitleState, WriteOutcome } from "@/server/watchlist";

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
  const states = new Map<number, TitleState>();
  const revisions = new Map<number, number>();
  const loading = new Set<number>();
  const listeners = new Set<() => void>();
  const observed = new Map<Element, number>();
  const visible = new Set<Element>();
  const checked = new Set<number>();
  let observer: IntersectionObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let retryDelay = 2_000;
  const notify = () => listeners.forEach((listen) => listen());
  const revision = (id: number) => revisions.get(id) ?? 0;
  function setTitle(id: number, title: TitleState) {
    revisions.set(id, revision(id) + 1);
    setIndexedTitle(id, title);
    notify();
  }
  function setIndexedTitle(id: number, title: TitleState) {
    states.set(id, title);
    const preview = values.get(id);
    if (preview?.list) values.set(id, { ...preview, list: title });
  }
  function put(id: number, value: Preview | null) {
    values.set(id, value);
    notify();
  }
  const visibleIds = () => [...new Set([...visible].map((element) => observed.get(element)!))];
  function schedule(delay: number) {
    if (running) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void readVisible(); }, delay);
  }
  async function readVisible() {
    const ids = visibleIds().filter((id) => !checked.has(id) && revision(id) === 0);
    if (!ids.length) return;
    running = true;
    let retry = false;
    try {
      for (let start = 0; start < ids.length; start += 50) {
        const batch = ids.slice(start, start + 50);
        const response = await fetch(`/api/watchlist/states?ids=${batch.join(",")}`, { signal: AbortSignal.timeout(5_000) });
        if (!response.ok) continue;
        const payload: { states: Record<number, TitleState>; pending: boolean } = await response.json();
        for (const id of batch) {
          if (revision(id) !== 0) continue;
          if (payload.states[id]) setIndexedTitle(id, payload.states[id]);
          else if (!payload.pending) states.delete(id);
          if (!payload.pending) checked.add(id);
        }
        retry ||= payload.pending;
        notify();
      }
    } catch {
      // L'apertura dell'anteprima può comunque leggere il titolo.
    } finally {
      running = false;
      if (visibleIds().some((id) => !ids.includes(id) && !checked.has(id) && revision(id) === 0)) schedule(35);
      else if (retry) {
        schedule(retryDelay);
        retryDelay = Math.min(30_000, retryDelay * 2);
      } else retryDelay = 2_000;
    }
  }
  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    get: (id: number) => values.get(id),
    title: (id: number) => states.get(id),
    setTitle,
    seedTitle(id: number, title: TitleState) {
      if (revision(id) === 0) setTitle(id, title);
    },
    observe(id: number, element: Element) {
      observer ??= new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!observed.has(target)) continue;
          if (isIntersecting) visible.add(target);
          else visible.delete(target);
        }
        if (visible.size) schedule(35);
      });
      observed.set(element, id);
      observer.observe(element);
      return () => {
        observer?.unobserve(element);
        observed.delete(element);
        visible.delete(element);
        if (!observed.size) {
          observer?.disconnect();
          observer = undefined;
          clearTimeout(timer);
        }
      };
    },
    put,
    async load(id: number, retry = false) {
      if (loading.has(id) || (!retry && values.get(id))) return;
      loading.add(id);
      const before = revision(id);
      values.delete(id);
      notify();
      try {
        const response = await fetch(`/api/preview?id=${id}`, { signal: AbortSignal.timeout(17_000) });
        const preview: Preview | null = response.ok ? await response.json() : null;
        if (preview?.list) {
          if (revision(id) === before) setTitle(id, preview.list);
          else preview.list = states.get(id) ?? preview.list;
        }
        put(id, preview);
      } catch {
        put(id, null);
      } finally {
        loading.delete(id);
      }
    },
  };
}

export type PreviewStore = ReturnType<typeof createPreviewStore>;

export const PreviewStoreContext = createContext<PreviewStore | null>(null);

export function useTitleState(id: number) {
  const store = useContext(PreviewStoreContext)!;
  const title = useSyncExternalStore(store.subscribe, () => store.title(id), () => undefined);
  const observe = useCallback((element: HTMLElement | null) => {
    if (element) return store.observe(id, element);
  }, [store, id]);
  return { store, title, observe };
}
