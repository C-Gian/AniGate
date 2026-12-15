import { describe, expect, it } from "vitest";
import {
  deriveSharedKey,
  formatPairingCode,
  generatePairingCode,
  generateX25519,
  normalizePairingCode,
  open,
  pairingProof,
  seal,
  sign,
  verify,
  verifyPairingProof,
} from "@/server/sync/crypto";
import { isPrivateAddress, parsePeerAddress } from "@/server/sync/net";
import { isNewer } from "@/server/sync/merge";
import { MediaSnapshotSchema, WireRowSchema } from "@/server/sync/wire";
import { userIdFor, uuidV5, watchlistIdFor } from "@/server/ids";

describe("rete privata (SPEC §18: solo LAN, mai internet)", () => {
  it.each([
    ["192.168.1.20", true],
    ["10.0.0.5", true],
    ["172.16.0.1", true],
    ["172.31.255.255", true],
    ["169.254.10.1", true],
    ["127.0.0.1", true],
    ["::1", true],
    ["fd12:3456::1", true],
    ["fe80::1%eth0", true],
    ["::ffff:192.168.0.2", true],
    ["172.32.0.1", false],
    ["8.8.8.8", false],
    ["100.64.0.1", false],
    ["2001:4860:4860::8888", false],
    ["::ffff:8.8.8.8", false],
    ["example.com", false],
    ["", false],
  ])("%s → %s", (ip, expected) => {
    expect(isPrivateAddress(ip)).toBe(expected);
  });

  it("campo manuale: IP privato con porta opzionale, niente nomi host né IP pubblici", () => {
    expect(parsePeerAddress("192.168.1.20")).toEqual({ host: "192.168.1.20", port: 3210 });
    expect(parsePeerAddress(" 192.168.1.20:4000 ")).toEqual({ host: "192.168.1.20", port: 4000 });
    expect(parsePeerAddress("[fe80::1]:4000")).toEqual({ host: "fe80::1", port: 4000 });
    expect(() => parsePeerAddress("8.8.8.8")).toThrow(/rete privata/);
    expect(() => parsePeerAddress("pc.local")).toThrow(/IP/);
    expect(() => parsePeerAddress("192.168.1.2:99999")).toThrow(/Porta/);
  });
});

describe("UUID", () => {
  it("UUIDv5 conforme (vettore RFC: namespace DNS, 'www.example.com')", () => {
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
  });
  it("id deterministici dalla chiave naturale; nome utente senza maiuscole", () => {
    expect(userIdFor("Mario")).toBe(userIdFor(" mario "));
    expect(watchlistIdFor("u", 1)).toBe(watchlistIdFor("u", 1));
    expect(watchlistIdFor("u", 1)).not.toBe(watchlistIdFor("u", 2));
  });
});

describe("conflitti: vince l'ultima modifica", () => {
  const a = { updatedAt: "2026-12-15T10:00:00.000Z", deviceId: "aaaaaaaa-0000-4000-8000-000000000000" };
  const b = { updatedAt: "2026-12-15T10:00:01.000Z", deviceId: "00000000-0000-4000-8000-000000000000" };
  it("timestamp più recente vince; a parità decide il device_id (stesso esito ovunque)", () => {
    expect(isNewer(b, a)).toBe(true);
    expect(isNewer(a, b)).toBe(false);
    const tie = { ...a, deviceId: "bbbbbbbb-0000-4000-8000-000000000000" };
    expect(isNewer(tie, a)).toBe(true);
    expect(isNewer(a, tie)).toBe(false);
    expect(isNewer(a, a)).toBe(false);
  });
});

describe("Zod sulle righe in arrivo", () => {
  it("copertina: solo AniList o percorso locale, altrimenti null", () => {
    const base = { anilistId: 1, title: "T", episodesCount: 1, status: null, seasonYear: null };
    expect(MediaSnapshotSchema.parse({ ...base, coverUrl: "https://s4.anilist.co/file/x.jpg" }).coverUrl).toMatch(/^https/);
    expect(MediaSnapshotSchema.parse({ ...base, coverUrl: "/cover-placeholder.svg" }).coverUrl).toBe("/cover-placeholder.svg");
    expect(MediaSnapshotSchema.parse({ ...base, coverUrl: "https://evil.example/x.jpg" }).coverUrl).toBeNull();
    expect(MediaSnapshotSchema.parse({ ...base, coverUrl: "//evil.example/x.jpg" }).coverUrl).toBeNull();
  });
  it("forma errata = errore, non crash", () => {
    expect(WireRowSchema.safeParse({ table: "watchlist", id: "x" }).success).toBe(false);
    expect(WireRowSchema.safeParse({ table: "sconosciuta" }).success).toBe(false);
  });
});

describe("crittografia di associazione e richieste", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";

  it("codice: 8 caratteri senza ambigui, formato e normalizzazione", () => {
    const code = generatePairingCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(normalizePairingCode(formatPairingCode(code).toLowerCase())).toBe(code);
  });

  it("X25519 + HKDF: stessa chiave sui due lati solo con lo stesso codice", () => {
    const ka = generateX25519();
    const kb = generateX25519();
    const onA = deriveSharedKey(ka, kb.publicKey, "ABCDEFGH", A, B);
    const onB = deriveSharedKey(kb, ka.publicKey, "abcd-efgh", B, A);
    expect(onA).toBe(onB);
    expect(deriveSharedKey(kb, ka.publicKey, "ABCDEFGJ", B, A)).not.toBe(onA);
  });

  it("prova del codice legata alle chiavi pubbliche", () => {
    const proof = pairingProof("ABCDEFGH", "request", [A, "pk"]);
    expect(verifyPairingProof("abcd-efgh", "request", [A, "pk"], proof)).toBe(true);
    expect(verifyPairingProof("ABCDEFGJ", "request", [A, "pk"], proof)).toBe(false);
    expect(verifyPairingProof("ABCDEFGH", "request", [A, "altro"], proof)).toBe(false);
  });

  it("HMAC: corpo, chiave, percorso alterati o orario fuori tolleranza → rifiuto", () => {
    const key = deriveSharedKey(generateX25519(), generateX25519().publicKey, "ABCDEFGH", A, B);
    const other = deriveSharedKey(generateX25519(), generateX25519().publicKey, "ABCDEFGH", A, B);
    const body = Buffer.from("ciao");
    const now = Date.parse("2026-12-15T12:00:00Z");
    const s = sign(key, "req", "POST", "/sync/v1/exchange", A, body, now);
    expect(verify(key, "req", "POST", "/sync/v1/exchange", s, body, now).ok).toBe(true);
    expect(verify(key, "req", "POST", "/sync/v1/exchange", s, Buffer.from("ciaO"), now).ok).toBe(false);
    expect(verify(other, "req", "POST", "/sync/v1/exchange", s, body, now).ok).toBe(false);
    expect(verify(key, "req", "POST", "/sync/v1/pair", s, body, now).ok).toBe(false);
    expect(verify(key, "res", "POST", "/sync/v1/exchange", s, body, now).ok).toBe(false);
    expect(verify(key, "req", "POST", "/sync/v1/exchange", s, body, now + 6 * 60_000).ok).toBe(false);
  });

  it("AES-GCM: decifra con la chiave giusta, rifiuta corpo alterato", () => {
    const key = deriveSharedKey(generateX25519(), generateX25519().publicKey, "ABCDEFGH", A, B);
    const sealed = seal(key, Buffer.from('{"x":1}'));
    expect(open(key, sealed).toString()).toBe('{"x":1}');
    sealed[sealed.length - 1] ^= 1;
    expect(() => open(key, sealed)).toThrow();
  });
});
