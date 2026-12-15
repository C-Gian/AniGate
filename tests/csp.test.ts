import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "@/server/security/csp";

describe("CSP", () => {
  it("produzione come SPEC §9", () => {
    const csp = buildCsp("production");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("media-src 'self' blob:");
    expect(csp).toContain("img-src 'self' data:");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("font-src 'self'");
    expect(csp).not.toContain("unsafe");
  });

  it("dev aggiunge unsafe-eval (script) e unsafe-inline (style)", () => {
    const csp = buildCsp("development");
    expect(csp).toContain("script-src 'self' 'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it("header applicati solo in produzione", () => {
    expect(securityHeaders("development")).toEqual([]);
    expect(securityHeaders("test")).toEqual([]);
    expect(securityHeaders("production").map((h) => h.key)).toContain("Content-Security-Policy");
  });
});
