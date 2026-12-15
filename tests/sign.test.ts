import { describe, expect, it } from "vitest";
import { proxyPath, signUrl, verifyUrl } from "@/server/proxy/sign";
import { TEST_SECRET } from "./setup-env";

const U = "https://cdn.example.test/v/master.m3u8?x=1";

describe("firma proxy", () => {
  it("firma base64url verificabile", () => {
    const s = signUrl(U, TEST_SECRET);
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(verifyUrl(U, s, TEST_SECRET)).toBe(true);
  });

  it("rifiuta url alterato, firma alterata, segreto diverso", () => {
    const s = signUrl(U, TEST_SECRET);
    expect(verifyUrl(`${U}&y=2`, s, TEST_SECRET)).toBe(false);
    expect(verifyUrl(U, `${s.slice(0, -1)}${s.endsWith("A") ? "B" : "A"}`, TEST_SECRET)).toBe(false);
    expect(verifyUrl(U, "corta", TEST_SECRET)).toBe(false);
    expect(verifyUrl(U, s, `${TEST_SECRET}x`)).toBe(false);
  });

  it("proxyPath codifica u e include s", () => {
    const p = proxyPath(U, TEST_SECRET);
    const params = new URL(p, "http://localhost").searchParams;
    expect(params.get("u")).toBe(U);
    expect(verifyUrl(U, params.get("s") ?? "", TEST_SECRET)).toBe(true);
  });
});
