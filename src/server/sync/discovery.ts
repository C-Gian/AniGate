import { Bonjour, type Service } from "bonjour-service";
import net from "node:net";
import { localDeviceId } from "./meta";
import { isPrivateAddress } from "./net";
import { getPeer, updatePeerAddress, updatePeerName } from "./peers";
import type { SyncContext } from "./state";
import { nowIso } from "../time";
import { LEGACY } from "@/lib/legacy-names";

/**
 * Scoperta dei dispositivi sulla LAN con mDNS/DNS-SD (SPEC §18), tipo di
 * servizio `_anigate-sync._tcp`. Pubblica questo dispositivo e cerca gli
 * altri; per quelli già associati aggiorna l'indirizzo e avvisa il motore.
 * Se mDNS non funziona, in Impostazioni si inserisce l'IP a mano.
 * Task 010: si pubblica e si cerca anche il tipo di servizio di prima del
 * rename, così un PC aggiornato e uno no continuano a vedersi.
 */
export const SERVICE_TYPE = "anigate-sync";
const SERVICE_TYPES = [SERVICE_TYPE, LEGACY.sync.serviceType] as const;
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
    for (const type of SERVICE_TYPES) {
      bonjour.publish({
        name: `AniGate ${ctx.state.deviceName} ${self.slice(0, 8)}`,
        type,
        port: ctx.state.port,
        txt: { id: self, name: ctx.state.deviceName, v: "1" },
      });
    }
    const onService = (service: Service) => {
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
    };
    const browsers = SERVICE_TYPES.map((type) => {
      const browser = bonjour.find({ type }, onService);
      browser.on("down", (service: Service) => {
        const txt = (service.txt ?? {}) as Record<string, unknown>;
        if (typeof txt.id === "string") ctx.state.discovered.delete(txt.id);
      });
      return browser;
    });
    const timer = setInterval(() => browsers.forEach((b) => b.update()), REFRESH_MS);
    timer.unref();
    if (ctx.state.mdns.status !== "error") ctx.state.mdns = { status: "on" };
    return () => {
      clearInterval(timer);
      browsers.forEach((b) => b.stop());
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
