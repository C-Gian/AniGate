import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const QUERY = "Frieren";

async function openFirstSearchResult(page: Page) {
  await page.goto(`/search?q=${QUERY}`);
  const first = page.getByTestId("media-card").first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test("home: tutte le sezioni con dati", async ({ page }) => {
  await page.goto("/");
  for (const title of ["Continua a guardare", "Trending", "Stagionali", "Più popolari", "In uscita"]) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  for (const id of ["h-trending", "h-seasonal", "h-popular"]) {
    await expect(page.locator(`section[aria-labelledby="${id}"]`).getByTestId("media-card").first()).toBeVisible();
  }
  await expect(page.locator('section[aria-labelledby="h-upcoming"] li').first()).toBeVisible();
});

test("ricerca: testo e filtri", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name: "Cerca" }).click();
  await page.getByLabel("Titolo").fill(QUERY);
  await page.getByRole("button", { name: "Cerca" }).click();
  await expect(page).toHaveURL(/q=Frieren/);
  await expect(page.getByTestId("media-card").first()).toContainText(/Frieren/i);

  await page.getByLabel("Formato").selectOption("TV");
  await page.getByRole("button", { name: "Cerca" }).click();
  await expect(page).toHaveURL(/format=TV/);
  await expect(page.getByTestId("media-card").first()).toBeVisible();
});

test("scheda: dati, episodi e watchlist", async ({ page }) => {
  await openFirstSearchResult(page);
  await expect(page.getByRole("list", { name: "Generi" }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByText("Studio", { exact: true })).toBeVisible();
  await expect(page.getByTestId("episode-link")).toHaveCount(3);

  await page.getByRole("combobox", { name: "Watchlist" }).selectOption("watching");
  await page.getByRole("button", { name: "Aggiungi alla watchlist" }).click();
  await expect(page.getByText("Ora: In visione")).toBeVisible();

  await page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name: "Watchlist" }).click();
  await expect(page.getByTestId("watchlist-row")).toHaveCount(1);
  await page.getByRole("link", { name: /In visione/ }).click();
  await expect(page.getByTestId("watchlist-row")).toHaveCount(1);
});

test("player: riproduzione, qualità, progresso salvato e ripreso", async ({ page }) => {
  await openFirstSearchResult(page);
  await page.getByTestId("episode-link").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);

  const video = page.getByTestId("player");
  await expect(video).toBeVisible();
  await expect(page.getByLabel("Qualità")).toBeVisible();
  await expect(page.getByLabel("Qualità").locator("option")).toHaveCount(3);
  await expect(page.getByRole("link", { name: "Episodio successivo →" })).toBeVisible();

  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(6);
  await expect(page.getByTestId("progress-status")).toContainText("Posizione salvata", { timeout: 15_000 });

  await page.getByRole("navigation", { name: "Principale" }).getByRole("link", { name: "Cronologia" }).click();
  await expect(page.getByTestId("history-row")).toHaveCount(1);

  await page.goto("/");
  const resume = page.getByTestId("continue-item").first();
  await expect(resume).toContainText("Ep. 1");
  await resume.click();
  await expect(page.getByTestId("progress-status")).toContainText("Ripresa da");
});

test("notifiche e impostazioni raggiungibili; health check del mock", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principale" });
  await nav.getByRole("link", { name: /Notifiche/ }).click();
  await expect(page.getByRole("heading", { name: "Notifiche" })).toBeVisible();

  await nav.getByRole("link", { name: "Impostazioni" }).click();
  await expect(page.getByTestId("provider-row")).toHaveCount(5);
  await page.getByRole("button", { name: "Esegui health check ora" }).click();
  await expect(page.getByTestId("provider-row").filter({ hasText: "mock" })).toContainText(/OK|Sconosciuto/);
  await page.getByRole("button", { name: "Svuota cache" }).click();
  await expect(page.getByRole("heading", { name: "Impostazioni" })).toBeVisible();
});
