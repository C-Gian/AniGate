/**
 * Immagine profilo (task 006): salvata SOLO nel browser, in IndexedDB. Mai sul
 * server, mai nel DB, mai nella sync. Se si cancellano i dati del browser
 * torna l'iniziale del nome. Solo codice client.
 */

import { LEGACY } from "./legacy-names";

const DB_NAME = "anigate-local";
const STORE = "avatars";

/** Lato del quadrato salvato (ridimensionato e ritagliato al centro). */
export const AVATAR_SIZE = 256;
/** Dimensione massima del file scelto. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** Evento della finestra: l'immagine di un account è cambiata (header e profilo si aggiornano). */
export const AVATAR_EVENT = "anigate:avatar";

function openNamed(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB non disponibile"));
  });
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("errore IndexedDB"));
    tx.onabort = () => reject(tx.error ?? new Error("transazione annullata"));
  });

/**
 * Migrazione task 010, una tantum per browser: le immagini del database
 * IndexedDB col nome di prima del rename passano in quello nuovo (senza
 * sovrascrivere un'immagine già salvata col nome nuovo), poi il vecchio
 * database viene cancellato, così un'immagine tolta dopo non torna.
 * Se qualcosa va storto il vecchio resta e si riprova al prossimo caricamento.
 */
async function migrateLegacyStore(): Promise<void> {
  if (typeof indexedDB.databases === "function") {
    const names = (await indexedDB.databases()).map((d) => d.name);
    if (!names.includes(LEGACY.indexedDb)) return;
  }
  const legacy = await openNamed(LEGACY.indexedDb);
  const entries: { key: IDBValidKey; value: unknown }[] = [];
  try {
    const tx = legacy.transaction(STORE, "readonly");
    const cursorReq = tx.objectStore(STORE).openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      entries.push({ key: cursor.key, value: cursor.value });
      cursor.continue();
    };
    await done(tx);
  } finally {
    legacy.close();
  }
  if (entries.length > 0) {
    const current = await openNamed(DB_NAME);
    try {
      const tx = current.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (const { key, value } of entries) {
        const has = store.count(key);
        has.onsuccess = () => {
          if (has.result === 0) store.put(value, key);
        };
      }
      await done(tx);
    } finally {
      current.close();
    }
  }
  await new Promise<void>((resolve) => {
    const del = indexedDB.deleteDatabase(LEGACY.indexedDb);
    del.onsuccess = () => resolve();
    del.onerror = () => resolve();
    del.onblocked = () => resolve();
  });
}

let migration: Promise<void> | null = null;

async function openStore(): Promise<IDBDatabase> {
  migration ??= migrateLegacyStore().catch(() => {
    migration = null;
  });
  await migration;
  return openNamed(DB_NAME);
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("errore IndexedDB"));
    });
  } finally {
    db.close();
  }
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("lettura non riuscita"));
    reader.readAsDataURL(blob);
  });

/** Immagine dell'account come data URL (la CSP ammette `data:` per le immagini), o null. */
export async function loadAvatar(userId: string): Promise<string | null> {
  try {
    const blob = await withStore<Blob | undefined>("readonly", (s) => s.get(userId) as IDBRequest<Blob | undefined>);
    return blob instanceof Blob ? await blobToDataUrl(blob) : null;
  } catch {
    return null;
  }
}

export async function saveAvatar(userId: string, image: Blob): Promise<void> {
  await withStore("readwrite", (s) => s.put(image, userId));
  window.dispatchEvent(new CustomEvent(AVATAR_EVENT, { detail: userId }));
}

export async function deleteAvatar(userId: string): Promise<void> {
  await withStore("readwrite", (s) => s.delete(userId));
  window.dispatchEvent(new CustomEvent(AVATAR_EVENT, { detail: userId }));
}

/** Errore dell'immagine profilo: il messaggio è una chiave del dizionario (task 009). */
export class AvatarError extends Error {}

/** Controlla formato e dimensione, poi ridimensiona a 256×256 (ritaglio centrale) nel browser. */
export async function resizeAvatar(file: File): Promise<Blob> {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) throw new AvatarError("avatar.badType");
  if (file.size > AVATAR_MAX_BYTES) throw new AvatarError("avatar.tooLarge");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AvatarError("avatar.unreadable");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new AvatarError("avatar.noCanvas");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new AvatarError("avatar.resizeFailed"))), "image/webp", 0.9),
  );
}
