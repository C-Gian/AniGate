/**
 * Ponte tra le modifiche locali e il motore di sync (SPEC §18).
 * Il motore gira nello stesso processo ma viene avviato da instrumentation.ts,
 * che Next impacchetta separatamente dalle route: lo stato condiviso passa da
 * `globalThis`. Senza motore (test, build) le chiamate non fanno nulla.
 */
export type SyncHooks = {
  /** Una riga sincronizzata è cambiata in locale: sincronizza appena possibile. */
  localChange: () => void;
  /** Sincronizza subito con tutti i dispositivi associati (attende al massimo `timeoutMs`). */
  syncNow: (reason: string, timeoutMs?: number) => Promise<void>;
};

type Holder = { __anistreamSyncHooks?: SyncHooks };

export function setSyncHooks(hooks: SyncHooks | undefined): void {
  (globalThis as typeof globalThis & Holder).__anistreamSyncHooks = hooks;
}

export function notifyLocalChange(): void {
  (globalThis as typeof globalThis & Holder).__anistreamSyncHooks?.localChange();
}

export async function syncNow(reason: string, timeoutMs?: number): Promise<void> {
  await (globalThis as typeof globalThis & Holder).__anistreamSyncHooks?.syncNow(reason, timeoutMs);
}
