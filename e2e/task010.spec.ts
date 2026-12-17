import type { Page } from "@playwright/test";
import { expect, signIn, test } from "./fixtures";

/**
 * Task 010: icone e logo nuovi, loader dell'app (anche con
 * prefers-reduced-motion) e immagine profilo che sopravvive al rename.
 * Il guard di fixtures.ts controlla che la CSP non blocchi nulla e che il
 * browser parli solo con localhost.
 */

/** Nome del DB IndexedDB delle versioni di prima del rename (vedi src/lib/legacy-names.ts). */
const LEGACY_IDB = "anistream-local";
const CURRENT_IDB = "anigate-local";

async function samplePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 48;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#e85d2a";
      ctx.fillRect(0, 0, 64, 48);
    }
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(base64, "base64");
}

test("icone dell'app, logo dell'header e loader serviti da localhost", async ({ page, request }) => {
  for (const [path, type] of [
    ["/favicon.ico", /image\/(x-icon|vnd\.microsoft\.icon)/],
    ["/icon.png", /image\/png/],
    ["/apple-icon.png", /image\/png/],
    ["/brand/logo.png", /image\/png/],
    ["/brand/loader.svg", /image\/svg\+xml/],
    ["/brand/loader-static.svg", /image\/svg\+xml/],
  ] as const) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-type"], path).toMatch(type);
  }
  // Il vecchio logo non c'è più.
  expect((await request.get("/logo.svg")).status()).toBe(404);

  await signIn(page, "e2e-brand");
  await page.goto("/");
  await expect(page.locator('head link[rel="icon"]').first()).toHaveAttribute("href", /\/(favicon\.ico|icon\.png)/);
  await expect(page.locator('head link[rel="apple-touch-icon"]')).toHaveAttribute("href", /\/apple-icon\.png/);
  const logo = page.getByRole("banner").getByRole("link", { name: /AniGate/ }).first();
  await expect(logo).toContainText("AniGate");
  await expect(logo.getByText("Gate", { exact: true })).toHaveClass(/text-brand/);
  const icon = logo.getByTestId("logo-icon");
  await expect(icon).toHaveAttribute("src", /brand%2Flogo\.png|\/brand\/logo\.png/);
  await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

/** Apre l'episodio 1 del primo risultato con il caricamento dello stream rallentato, così il loader resta visibile. */
async function openSlowPlayer(page: Page): Promise<void> {
  await page.route("**/api/proxy**", async (route) => {
    await new Promise((r) => setTimeout(r, 2_500));
    await route.continue();
  });
  await page.goto("/search?q=Frieren");
  await page.getByTestId("media-card").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
}

test("player: il loader dell'app durante il caricamento, poi sparisce", async ({ page }) => {
  await signIn(page, "e2e-loader");
  await openSlowPlayer(page);
  const loader = page.getByTestId("player-box").getByTestId("app-loader");
  await expect(loader).toBeVisible();
  await expect(loader).toHaveAttribute("role", "status");
  await expect(loader).toContainText("Loading…");
  const img = loader.locator("img");
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  expect(await img.evaluate((i: HTMLImageElement) => i.currentSrc)).toMatch(/\/brand\/loader\.svg$/);
  await expect(loader).toHaveCount(0, { timeout: 30_000 });
});

test("prefers-reduced-motion: il loader è la versione ferma", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "e2e-loader-still");
  await openSlowPlayer(page);
  const img = page.getByTestId("player-box").getByTestId("app-loader").locator("img");
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  expect(await img.evaluate((i: HTMLImageElement) => i.currentSrc)).toMatch(/\/brand\/loader-static\.svg$/);
});

test("immagine profilo salvata col nome di prima: si ritrova dopo l'aggiornamento", async ({ page }) => {
  await signIn(page, "e2e-legacy-avatar");
  await page.goto("/profile");
  await page.getByTestId("avatar-editor").getByLabel("Choose profile image").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await samplePng(page) });
  const avatar = page.getByRole("banner").getByTestId("avatar");
  await expect(avatar).toHaveAttribute("data-has-image", "true");

  // Riporta il browser a com'era prima del rename: stesse voci, ma nel DB IndexedDB col nome di prima.
  const moved = await page.evaluate(
    async ({ from, to }) => {
      const open = (name: string, upgrade?: (db: IDBDatabase) => void) =>
        new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open(name, 1);
          req.onupgradeneeded = () => upgrade?.(req.result);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      const done = (tx: IDBTransaction) =>
        new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      const current = await open(from);
      const read = current.transaction("avatars", "readonly").objectStore("avatars");
      const [keys, values] = await Promise.all(
        [read.getAllKeys(), read.getAll()].map(
          (r) =>
            new Promise<unknown[]>((resolve, reject) => {
              r.onsuccess = () => resolve(r.result as unknown[]);
              r.onerror = () => reject(r.error);
            }),
        ),
      );
      current.close();
      const legacy = await open(to, (db) => db.createObjectStore("avatars"));
      const tx = legacy.transaction("avatars", "readwrite");
      keys.forEach((k, i) => tx.objectStore("avatars").put(values[i], k as IDBValidKey));
      await done(tx);
      legacy.close();
      await new Promise<void>((resolve, reject) => {
        const del = indexedDB.deleteDatabase(from);
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
      });
      return keys.length;
    },
    { from: CURRENT_IDB, to: LEGACY_IDB },
  );
  expect(moved).toBe(1);

  await page.reload();
  await expect(avatar).toHaveAttribute("data-has-image", "true");
  await expect(avatar.locator("img")).toHaveAttribute("src", /^data:image\/(webp|png);base64,/);
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names).toContain(CURRENT_IDB);
  expect(names).not.toContain(LEGACY_IDB);
});
