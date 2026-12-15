export type CspMode = "development" | "production";

/**
 * CSP (SPEC §9). Applicata sempre, in dev e in produzione, da src/proxy.ts
 * con un nonce nuovo a ogni richiesta.
 *
 * | direttiva   | produzione                 | dev (in più)        |
 * |-------------|----------------------------|---------------------|
 * | script-src  | 'self' 'nonce-…'           | 'unsafe-eval'       |
 * | connect-src | 'self'                     | ws://localhost:*    |
 * | (altre)     | uguali                     | —                   |
 */
export function buildCsp(mode: CspMode, nonce: string): string {
  const dev = mode === "development";
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", `'nonce-${nonce}'`, ...(dev ? ["'unsafe-eval'"] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["media-src", ["'self'", "blob:"]],
    ["img-src", ["'self'", "data:"]],
    ["connect-src", ["'self'", ...(dev ? ["ws://localhost:*"] : [])]],
    ["font-src", ["'self'"]],
    ["worker-src", ["'self'", "blob:"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export function cspMode(nodeEnv: string | undefined): CspMode {
  return nodeEnv === "development" ? "development" : "production";
}

export type HeaderEntry = { key: string; value: string };

/** Header di sicurezza statici (la CSP è per richiesta, in src/proxy.ts). */
export function securityHeaders(): HeaderEntry[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "no-referrer" },
  ];
}
