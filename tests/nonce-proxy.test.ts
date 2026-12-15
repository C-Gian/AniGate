import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "@/proxy";

const nonceOf = (csp: string | null) => /'nonce-([^']+)'/.exec(csp ?? "")?.[1];

describe("src/proxy.ts: nonce per richiesta", () => {
  it("CSP sulla response con nonce base64 da 16 byte", () => {
    const res = proxy(new NextRequest("http://localhost:3000/"));
    const nonce = nonceOf(res.headers.get("content-security-policy"));
    expect(nonce).toBeDefined();
    expect(Buffer.from(nonce ?? "", "base64")).toHaveLength(16);
  });

  it("nonce e CSP passati anche alla request (x-nonce + Content-Security-Policy)", () => {
    const res = proxy(new NextRequest("http://localhost:3000/watch/1/1"));
    const nonce = nonceOf(res.headers.get("content-security-policy"));
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(nonceOf(res.headers.get("x-middleware-request-content-security-policy"))).toBe(nonce);
  });

  it("nonce diverso a ogni richiesta", () => {
    const a = nonceOf(proxy(new NextRequest("http://localhost:3000/")).headers.get("content-security-policy"));
    const b = nonceOf(proxy(new NextRequest("http://localhost:3000/")).headers.get("content-security-policy"));
    expect(a).not.toBe(b);
  });

  it("il matcher esclude /api e gli asset statici", () => {
    const re = new RegExp(`^${config.matcher[0].source}$`);
    expect(re.test("/")).toBe(true);
    expect(re.test("/watch/1/1")).toBe(true);
    expect(re.test("/api/proxy")).toBe(false);
    expect(re.test("/_next/static/chunks/a.js")).toBe(false);
  });
});
