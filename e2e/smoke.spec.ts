import type { Page } from "@playwright/test";
import { expect, showPlayerControls, signIn, test, userMenu } from "./fixtures";

const QUERY = "Frieren";

// Tutte le pagine richiedono un account (SPEC §18): il primo test lo crea, gli altri entrano.
test.beforeEach(async ({ page }) => {
  await signIn(page, "e2e");
});

test("account: senza sessione si va al login; uscita e nuovo accesso", async ({ page, browser }) => {
  const anon = await browser.newContext();
  const p = await anon.newPage();
  await p.goto("/watchlist");
  await expect(p).toHaveURL(/\/login$/);
  await expect(p.getByTestId("user-menu")).toHaveCount(0);
  await anon.close();

  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === "anistream_session");
  expect(session?.httpOnly).toBe(true);
  expect(session?.expires).toBe(-1); // cookie di sessione, non persistente

  await userMenu(page, "Sign out");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Username").fill("e2e");
  await page.getByLabel("Password", { exact: true }).fill("sbagliata");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong username or password.")).toBeVisible();
  await signIn(page, "e2e");
  await expect(page.getByTestId("current-user")).toHaveText("e2e");
});

/** Primo risultato della ricerca: la scheda rimanda alla pagina unica scheda/player sull'episodio 1. */
async function openFirstSearchResult(page: Page) {
  await page.goto(`/search?q=${QUERY}`);
  const first = page.getByTestId("media-card").first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Sceglie una lista dal menu della riga sotto il player (task 009: unico menu watchlist della pagina). */
async function addToList(page: Page, list: string) {
  await page.getByTestId("player-list-state").click();
  await page.getByRole("menuitemradio", { name: list }).click();
  await expect(page.getByTestId("player-list-state")).toContainText(list);
}

test("ricerca: testo e filtri", async ({ page }) => {
  await page.goto("/");
  // Invio a campo vuoto nella ricerca dell'header apre la pagina di ricerca (task 007).
  await page.getByRole("combobox", { name: "Search anime" }).press("Enter");
  await expect(page).toHaveURL(/\/search/);
  await page.getByLabel("Text", { exact: true }).fill(QUERY);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=Frieren/);
  await expect(page.getByTestId("media-card").first()).toContainText(/Frieren/i);

  await page.getByLabel("Format", { exact: true }).selectOption("TV");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/format=TV/);
  await expect(page.getByTestId("media-card").first()).toBeVisible();
});

test("scheda: dati, episodi e watchlist", async ({ page }) => {
  await openFirstSearchResult(page);
  await expect(page.getByRole("list", { name: "Genres" }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByText("Studio", { exact: true })).toBeVisible();
  // Il mock ha tanti episodi quanti l'anime su AniList (sotto i 100: lista normale).
  const panel = page.getByTestId("episode-panel");
  await expect(panel).toHaveAttribute("data-view", "list");
  const count = Number((await panel.getByRole("heading").textContent())?.match(/\((\d+)\)/)?.[1]);
  expect(count).toBeGreaterThan(3);
  await expect(page.getByTestId("episode-link")).toHaveCount(count);

  await addToList(page, "Watching");
  await userMenu(page, "Watchlist");
  await expect(page.getByTestId("watchlist-row")).toHaveCount(1);
  await page.getByRole("link", { name: /Watching/ }).click();
  await expect(page.getByTestId("watchlist-row")).toHaveCount(1);
});

test("player: riproduzione, qualità, progresso salvato e ripreso", async ({ page }) => {
  await openFirstSearchResult(page);
  await page.getByTestId("episode-link").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);

  const video = page.getByTestId("player");
  await expect(video).toBeVisible();
  await expect(page.getByTestId("episode-link").first()).toHaveAttribute("aria-current", "page");
  await showPlayerControls(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  // Qualità: Auto + le due varianti dello stream mock.
  await expect(page.getByRole("menuitemradio", { name: "Auto" })).toBeVisible();
  await expect(page.getByRole("menuitemradio", { name: /^\d+p$/ })).toHaveCount(2);
  await page.keyboard.press("Escape");

  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(6);
  // Pausa subito (salva la posizione): lo stream mock dura 20 s e a fine episodio Auto next passerebbe al 2.
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  // Task 008: "Posizione salvata" non è più scritto sotto il player; il dato è sull'elemento.
  await expect(page.getByTestId("player-box")).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });

  await userMenu(page, "History");
  await expect(page.getByTestId("history-row")).toHaveCount(1);

  await page.goto("/");
  const resume = page.getByTestId("continue-item").first();
  await expect(resume).toContainText("Ep. 1");
  await resume.click();
  await expect(page.getByTestId("player-box")).toHaveAttribute("data-resume-from", /^[1-9]\d*$/);
});

test("notifiche e impostazioni raggiungibili; health check del mock", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("bell").click();
  await expect(page.getByRole("dialog", { name: "Notifications panel" })).toBeVisible();
  await page.getByRole("link", { name: "See all" }).click();
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible();

  await userMenu(page, "Settings");
  await expect(page.getByTestId("provider-row")).toHaveCount(5);
  await page.getByRole("button", { name: "Run health check now" }).click();
  await expect(page.getByTestId("provider-row").filter({ hasText: "mock" })).toContainText(/OK|Unknown/);
  await page.getByRole("button", { name: "Clear cache" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
});

test("impostazioni: preferenze dell'account, servizio di sync, backup JSON", async ({ page }) => {
  await page.goto("/settings");
  await page.getByLabel("Preferred quality").selectOption("240");
  await page.getByLabel("Go to the next episode automatically").uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preferences saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Preferred quality")).toHaveValue("240");
  await expect(page.getByLabel("Go to the next episode automatically")).not.toBeChecked();

  await expect(page.getByTestId("sync-server-status")).toContainText("listening");
  await page.getByRole("button", { name: "Show pairing code" }).click();
  await expect(page.getByTestId("pairing-code")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Show pairing code" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export JSON" }).click();
  const file = await (await download).path();
  const fs = await import("node:fs");
  const backup = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(backup).toMatchObject({ format: "anistream-backup", version: 1, username: "e2e" });
  expect(backup.watchlist.length).toBeGreaterThan(0);

  await page.getByLabel("Backup file (.json)").setInputFiles(file);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Backup imported" })).toBeVisible();

  // Il player usa la qualità preferita: "fino a 240p" sceglie la variante più alta entro 240
  // (lo stream mock ha 184p e 288p) invece di "Auto".
  await page.goto("/watchlist");
  await page.getByTestId("watchlist-row").first().getByRole("link").first().click();
  await page.getByTestId("episode-link").first().click();
  await showPlayerControls(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("menuitemradio", { name: "184p" })).toHaveAttribute("aria-checked", "true");
});
