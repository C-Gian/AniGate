import { expect, test } from "@playwright/test";

/**
 * Unico smoke (SPEC §12): home, ricerca, scheda, player che parte, e ogni
 * richiesta del browser solo verso localhost. Provider video mock, AniList
 * reale lato server.
 */
test("smoke: home, ricerca, scheda, player; il browser chiama solo localhost", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "localhost") {
      external.push(req.url());
    }
  });

  // Tutte le pagine richiedono un account (SPEC §18): DB e2e nuovo a ogni run.
  await page.goto("/register");
  await page.getByLabel("Username").fill("e2e");
  await page.getByLabel("Password", { exact: true }).fill("password-e2e");
  await page.getByLabel("Repeat the password").fill("password-e2e");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("e2e");

  // Home.
  await page.goto("/");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Ricerca.
  await page.goto("/search?q=Frieren");
  const first = page.getByTestId("media-card").first();
  await expect(first).toContainText(/Frieren/i);

  // Scheda (pagina unica scheda/player sull'episodio 1).
  await first.click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("episode-link").first()).toBeVisible();

  // Player che parte.
  const video = page.getByTestId("player");
  await expect(video).toBeVisible();
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30_000 }).toBeGreaterThan(2);

  expect(external, "richieste del browser verso host esterni").toEqual([]);
});
