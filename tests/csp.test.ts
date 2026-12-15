import { describe, expect, it } from "vitest";
import { buildCsp, cspMode, securityHeaders } from "@/server/security/csp";

const directive = (csp: string, name: string) =>
  csp.split("; ").find((d) => d.startsWith(`${name} `));

describe("CSP (SPEC §9)", () => {
  it("produzione: nonce, niente unsafe-eval, connect-src solo 'self'", () => {
    const csp = buildCsp("production", "abc123==");
    expect(directive(csp, "default-src")).toBe("default-src 'self'");
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'nonce-abc123=='");
    expect(directive(csp, "style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(directive(csp, "media-src")).toBe("media-src 'self' blob:");
    expect(directive(csp, "img-src")).toBe("img-src 'self' data:");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
    expect(directive(csp, "font-src")).toBe("font-src 'self'");
    expect(directive(csp, "worker-src")).toBe("worker-src 'self' blob:");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("dev: in più 'unsafe-eval' e ws://localhost:* per l'HMR", () => {
    const csp = buildCsp("development", "n");
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'nonce-n' 'unsafe-eval'");
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' ws://localhost:*");
  });

  it("modalità: solo NODE_ENV=development è dev", () => {
    expect(cspMode("development")).toBe("development");
    expect(cspMode("production")).toBe("production");
    expect(cspMode("test")).toBe("production");
    expect(cspMode(undefined)).toBe("production");
  });

  it("header statici senza CSP (la CSP è per richiesta)", () => {
    const keys = securityHeaders().map((h) => h.key);
    expect(keys).toEqual(["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]);
  });
});
