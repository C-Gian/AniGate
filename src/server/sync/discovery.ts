import { Bonjour, type Service } from "bonjour-service";
import net from "node:net";
import { localDeviceId } from "./meta";
import { isPrivateAddress } from "./net";
import { getPeer, updatePeerAddress, updatePeerName } from "./peers";
import type { SyncContext } from "./state";
import { nowIso } from "../time";

/**
 * Scoperta dei dispositivi sulla LAN con mDNS/DNS-SD (SPEC §18), tipo di
 * servizio `_anistream-sync._tcp`. Pubblica questo dispositivo e cerca gli
 * altri; per quelli già associati aggiorna l'indirizzo e avvisa il motore.
 * Se mDNS non funziona, in Impostazioni si inserisce l'IP a mano.
 */
export const SERVICE_TYPE = "anistream-sync";
const REFRESH_MS = 30_000;

type Stop = () => void;

function pickAddress(service: Service): string | null {
  const candidates = [...(service.addresses ?? []), service.referer?.address ?? ""].filter((a) => isPrivateAddress(a));
  return candidates.find((a) => net.isIPv4(a)) ?? candidates[0] ?? null;
}

export function startDiscovery(ctx: SyncContext, onPeerSeen: (deviceId: string) => void): Stop {
  const self = localDeviceId(ctx.db);
  const bonjour = new Bonjour({}, (error: unknown) => {
    ctx.state.mdns = { status: "error", error: error instanceof Error ? error.message : String(error) };
  });
  try {
    bonjour.publish({
      name: `AniStream ${ctx.state.deviceName} ${self.slice(0, 8)}`,
      type: SERVICE_TYPE,
      port: ctx.state.port,
      txt: { id: self, name: ctx.state.deviceName, v: "1" },
    });
    const browser = bonjour.find({ type: SERVICE_TYPE }, (service) => {
      const txt = (service.txt ?? {}) as Record<string, unknown>;
      const deviceId = typeof txt.id === "string" ? txt.id : "";
      const name = typeof txt.name === "string" ? txt.name.slice(0, 64) : service.name;
      const host = pickAddress(service);
      if (!deviceId || deviceId === self || !host || !Number.isInteger(service.port)) return;
      ctx.state.discovered.set(deviceId, { deviceId, name, host, port: service.port, lastSeenAt: nowIso() });
      const peer = getPeer(ctx.db, deviceId);
      if (peer) {
        if (peer.host !== host || peer.port !== service.port) updatePeerAddress(ctx.db, deviceId, host, service.port);
        if (peer.name !== name) updatePeerName(ctx.db, deviceId, name);
        onPeerSeen(deviceId);
      }
    });
    browser.on("down", (service) => {
      const txt = (service.txt ?? {}) as Record<string, unknown>;
      if (typeof txt.id === "string") ctx.state.discovered.delete(txt.id);
    });
    const timer = setInterval(() => browser.update(), REFRESH_MS);
    timer.unref();
    if (ctx.state.mdns.status !== "error") ctx.state.mdns = { status: "on" };
    return () => {
      clearInterval(timer);
      browser.stop();
      bonjour.unpublishAll(() => bonjour.destroy());
    };
  } catch (error) {
    ctx.state.mdns = { status: "error", error: error instanceof Error ? error.message : String(error) };
    try {
      bonjour.destroy();
    } catch {
      // già chiuso
    }
    return () => undefined;
  }
}
