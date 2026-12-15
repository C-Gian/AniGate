/**
 * Immagine profilo (task 006): salvata SOLO nel browser, in IndexedDB. Mai sul
 * server, mai nel DB, mai nella sync. Se si cancellano i dati del browser
 * torna l'iniziale del nome. Solo codice client.
 */

const DB_NAME = "anistream-local";
const STORE = "avatars";

/** Lato del quadrato salvato (ridimensionato e ritagliato al centro). */
export const AVATAR_SIZE = 256;
/** Dimensione massima del file scelto. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** Evento della finestra: l'immagine di un account è cambiata (header e profilo si aggiornano). */
export const AVATAR_EVENT = "anistream:avatar";

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB non disponibile"));
  });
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

export class AvatarError extends Error {}

/** Controlla formato e dimensione, poi ridimensiona a 256×256 (ritaglio centrale) nel browser. */
export async function resizeAvatar(file: File): Promise<Blob> {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) throw new AvatarError("Formato non supportato: usa PNG, JPG o WebP.");
  if (file.size > AVATAR_MAX_BYTES) throw new AvatarError("Immagine troppo grande: massimo 5 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AvatarError("Il file non è un'immagine leggibile.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new AvatarError("Ridimensionamento non disponibile in questo browser.");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new AvatarError("Ridimensionamento non riuscito."))), "image/webp", 0.9),
  );
}
