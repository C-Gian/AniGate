import type { LookupAddress, LookupOptions } from "node:dns";
import type { LookupFunction } from "node:net";

type Cached = { expiresAt: number; addresses: LookupAddress[] };

const TTL_MS = 60_000;
const cache = new Map<string, Cached>();

export function clearDohCache(): void {
  cache.clear();
}

/**
 * `lookup` che risolve via DNS over HTTPS (RFC 8484, JSON API).
 * Evita il resolver dell'operatore. Solo record A: se un host è IPv6-only
 * la risoluzione fallisce e il chiamante ripiega sul resolver di sistema.
 */
export function createDohLookup(endpoint: string): LookupFunction {
  return ((
    hostname: string,
    options: LookupOptions,
    callback: (...args: unknown[]) => void,
  ) => {
    const all = Boolean((options as { all?: boolean } | undefined)?.all);

    const done = (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => {
      if (error) return callback(error);
      if (all) return callback(null, addresses);
      const first = addresses[0];
      if (!first) {
        const err: NodeJS.ErrnoException = new Error(`ENOTFOUND ${hostname}`);
        err.code = "ENOTFOUND";
        return callback(err);
      }
      callback(null, first.address, first.family);
    };

    const cached = cache.get(hostname);
    if (cached && cached.expiresAt > Date.now()) return done(null, cached.addresses);

    const url = new URL(endpoint);
    url.searchParams.set("name", hostname);
    url.searchParams.set("type", "A");

    void fetch(url, { headers: { Accept: "application/dns-json" } })
      .then((response) =>
        response.ok ? response.json() : Promise.reject(new Error(`DoH ${response.status}`)),
      )
      .then((body: unknown) => {
        const answers = (body as { Answer?: { type: number; data: string }[] }).Answer ?? [];
        const addresses: LookupAddress[] = answers
          .filter((a) => a.type === 1)
          .map((a) => ({ address: a.data, family: 4 }));
        if (addresses.length === 0) throw new Error(`DoH: nessun record A per ${hostname}`);
        cache.set(hostname, { expiresAt: Date.now() + TTL_MS, addresses });
        done(null, addresses);
      })
      .catch((error: unknown) => {
        const err: NodeJS.ErrnoException =
          error instanceof Error ? error : new Error("DoH fallito");
        err.code = "ENOTFOUND";
        done(err, []);
      });
  }) as LookupFunction;
}