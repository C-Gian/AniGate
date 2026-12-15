export type CspMode = "development" | "production";

/** SPEC §9. In dev si aggiungono 'unsafe-eval' (script) e 'unsafe-inline' (style). */
export function buildCsp(mode: CspMode): string {
  const dev = mode === "development";
  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", dev ? ["'self'", "'unsafe-eval'"] : ["'self'"]],
    ["style-src", dev ? ["'self'", "'unsafe-inline'"] : ["'self'"]],
    ["media-src", ["'self'", "blob:"]],
    ["img-src", ["'self'", "data:"]],
    ["connect-src", ["'self'"]],
    ["font-src", ["'self'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export type HeaderEntry = { key: string; value: string };

/** Header di sicurezza: applicati solo quando NODE_ENV === "production". */
export function securityHeaders(nodeEnv: string | undefined): HeaderEntry[] {
  if (nodeEnv !== "production") return [];
  return [
    { key: "Content-Security-Policy", value: buildCsp("production") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "no-referrer" },
  ];
}
