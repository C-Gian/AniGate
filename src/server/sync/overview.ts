import { getDb } from "../db/client";
import { formatPairingCode } from "./crypto";
import { localDeviceId } from "./meta";
import { hostForUrl } from "./net";
import { listPeers } from "./peers";
import { getSyncState } from "./state";

/** Dati pronti per la sezione "Sincronizzazione" delle Impostazioni (SPEC §18). */
export function getSyncOverview() {
  const db = getDb();
  const state = getSyncState();
  const peers = listPeers(db);
  const paired = new Set(peers.map((p) => p.deviceId));
  const pairing = state.pairing && state.pairing.expiresAt > Date.now() ? state.pairing : null;
  return {
    device: {
      id: localDeviceId(db),
      name: state.deviceName,
      port: state.port,
      server: state.server,
      mdns: state.mdns,
    },
    pairingCode: pairing ? { code: formatPairingCode(pairing.code), expiresAt: new Date(pairing.expiresAt).toISOString() } : null,
    peers: peers.map((p) => ({
      deviceId: p.deviceId,
      name: p.name,
      address: `${hostForUrl(p.host)}:${p.port}`,
      pairedAt: p.pairedAt,
      lastSyncAt: p.lastSyncAt,
      lastError: p.lastError,
      syncing: state.running.has(p.deviceId),
    })),
    discovered: [...state.discovered.values()]
      .filter((d) => !paired.has(d.deviceId))
      .map((d) => ({ deviceId: d.deviceId, name: d.name, address: `${hostForUrl(d.host)}:${d.port}` })),
  };
}
