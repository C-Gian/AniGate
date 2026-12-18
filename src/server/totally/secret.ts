import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DB_FILE } from "../db/client";

/**
 * Cifratura del refresh token di To:Tally nel DB (task 013, blocco C):
 * AES-256-GCM con una chiave di 32 byte casuali in `data/totally.key` (accanto
 * al DB, creata al primo uso; `data/` è ignorata da git). Formato:
 * `v1.<iv>.<tag>.<cifrato>` in base64url.
 */
const KEY_FILE = path.join(path.dirname(DB_FILE), "totally.key");

type KeyHolder = { __anigateTotallyKey?: Buffer };

function key(): Buffer {
  const holder = globalThis as typeof globalThis & KeyHolder;
  if (holder.__anigateTotallyKey) return holder.__anigateTotallyKey;
  let value: Buffer;
  if (fs.existsSync(KEY_FILE)) {
    value = fs.readFileSync(KEY_FILE);
    if (value.length !== 32) throw new Error(`${KEY_FILE}: la chiave deve essere di 32 byte`);
  } else {
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    value = randomBytes(32);
    // "wx": se due processi la creano insieme, vince il primo e l'altro la rilegge.
    try {
      fs.writeFileSync(KEY_FILE, value, { flag: "wx", mode: 0o600 });
    } catch {
      value = fs.readFileSync(KEY_FILE);
    }
  }
  holder.__anigateTotallyKey = value;
  return value;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** null se il valore non è leggibile (chiave cambiata, dato alterato). */
export function decryptSecret(stored: string): string | null {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
