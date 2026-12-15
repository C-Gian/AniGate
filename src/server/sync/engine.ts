import type { Server } from "node:http";
import { getSyncEnv } from "../env";
import { exchangeWithPeer } from "./client";
import { startDiscovery } from "./discovery";
import { listPeers } from "./peers";
import { createSyncServer } from "./server";
import { setSyncHooks } from "./signal";
import { defaultSyncContext, type SyncContext } from "./state";

/**
 * Motore della sync (SPEC §18), avviato da instrumentation.ts nello stesso
 * processo dell'app: server di sync sulla sua porta LAN, mDNS, e scambi
 * all'avvio, al login, ogni 30 s, subito dopo ogni modifica e quando un
 * dispositivo associato ricompare sulla rete. Offline non succede nulla di
 * male: le modifiche restano nel DB locale e partono al primo scambio riuscito.
 */
export const SYNC_INTERVAL_MS = 30_000;
const STARTUP_DELAY_MS = 2_000;
const CHANGE_DEBOUNCE_MS = 300;

/** Sincronizza con un dispositivo; se uno scambio è già in corso, ne accoda uno solo. */
export function syncPeer(ctx: SyncContext, deviceId: string): Promise<void> {
  const running = ctx.state.running.get(deviceId);
  if (running) {
    let rerun = ctx.state.queued.get(deviceId);
    if (!rerun) {
      rerun = running.then(() => {
        ctx.state.queued.delete(deviceId);
        return syncPeer(ctx, deviceId);
      });
      ctx.state.queued.set(deviceId, rerun);
    }
    return rerun;
  }
  const task = exchangeWithPeer(ctx, deviceId)
    .then(() => undefined)
    .catch(() => undefined) // errore già salvato in sync_peers.last_error e mostrato in Impostazioni
    .finally(() => ctx.state.running.delete(deviceId));
  ctx.state.running.set(deviceId, task);
  return task;
}

export async function syncAll(ctx: SyncContext): Promise<void> {
  await Promise.all(listPeers(ctx.db).map((p) => syncPeer(ctx, p.deviceId)));
}

type EngineHolder = { __anistreamSyncEngine?: { server: Server | null; stop: () => void } };

export function startSyncEngine(ctx: SyncContext = defaultSyncContext()): void {
  const holder = globalThis as typeof globalThis & EngineHolder;
  if (holder.__anistreamSyncEngine) return;

  const env = getSyncEnv();
  const server = createSyncServer(ctx, { onPaired: (id) => void syncPeer(ctx, id) });
  server.on("error", (error: NodeJS.ErrnoException) => {
    ctx.state.server = {
      status: "error",
      error:
        error.code === "EADDRINUSE"
          ? `porta ${ctx.state.port} già in uso (cambia SYNC_PORT in .env)`
          : error.message,
    };
    console.error(`[sync] server non avviato: ${ctx.state.server.error}`);
  });
  // Unica eccezione LAN della SPEC: il servizio di sync ascolta su tutte le
  // interfacce e accetta solo indirizzi privati; l'app web resta su localhost.
  server.listen(ctx.state.port, "0.0.0.0", () => {
    ctx.state.server = { status: "listening" };
  });
  server.unref();

  const stopDiscovery = env.mdns ? startDiscovery(ctx, (id) => void syncPeer(ctx, id)) : () => undefined;

  let debounce: NodeJS.Timeout | null = null;
  setSyncHooks({
    localChange: () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void syncAll(ctx), CHANGE_DEBOUNCE_MS);
      debounce.unref();
    },
    syncNow: async (_reason, timeoutMs = 10_000) => {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        syncAll(ctx),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
          timer.unref();
        }),
      ]);
      if (timer) clearTimeout(timer);
    },
  });

  const first = setTimeout(() => void syncAll(ctx), STARTUP_DELAY_MS);
  const every = setInterval(() => void syncAll(ctx), SYNC_INTERVAL_MS);
  first.unref();
  every.unref();

  holder.__anistreamSyncEngine = {
    server,
    stop: () => {
      clearTimeout(first);
      clearInterval(every);
      stopDiscovery();
      setSyncHooks(undefined);
      server.close();
    },
  };
}
