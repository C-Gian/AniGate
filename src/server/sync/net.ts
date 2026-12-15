import net from "node:net";

/**
 * Solo rete privata, mai internet (SPEC §18): il servizio di sync accetta
 * connessioni e contatta dispositivi solo su questi indirizzi.
 * IPv4: 10/8, 172.16/12, 192.168/16, 169.254/16 (link-local), 127/8 (loopback).
 * IPv6: ::1, fc00::/7 (ULA), fe80::/10 (link-local); IPv4 mappati (::ffff:a.b.c.d).
 */
export function isPrivateAddress(raw: string | undefined | null): boolean {
  if (!raw) return false;
  let ip = raw.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zone = ip.indexOf("%");
  if (zone >= 0) ip = ip.slice(0, zone);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) ip = mapped[1];

  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1") return true;
    const first = parseInt(lower.split(":")[0] || "0", 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

export const DEFAULT_SYNC_PORT = 3210;

/**
 * Legge "IP" o "IP:porta" ("[IPv6]:porta" per IPv6) dal campo manuale delle
 * Impostazioni. Solo indirizzi IP privati: niente nomi host, niente internet.
 */
export function parsePeerAddress(input: string, defaultPort = DEFAULT_SYNC_PORT): { host: string; port: number } {
  const text = input.trim();
  let host = text;
  let port = defaultPort;
  const v6 = /^\[([^\]]+)\](?::(\d+))?$/.exec(text);
  const v4 = /^([^:]+):(\d+)$/.exec(text);
  if (v6) {
    host = v6[1];
    if (v6[2]) port = Number(v6[2]);
  } else if (v4) {
    host = v4[1];
    port = Number(v4[2]);
  }
  if (!net.isIP(host)) throw new Error("Scrivi un indirizzo IP (es. 192.168.1.20 o 192.168.1.20:3210).");
  if (!isPrivateAddress(host)) throw new Error("Sono ammessi solo indirizzi della rete privata (es. 192.168.x.x, 10.x.x.x).");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta non valida.");
  return { host, port };
}

/** Per gli URL: IPv6 tra parentesi quadre. */
export const hostForUrl = (host: string) => (net.isIPv6(host) ? `[${host}]` : host);
