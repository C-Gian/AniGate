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

  // Tutte le pagine richiedono l'accesso (SPEC §18). Task 013: account del finto To:Tally (TOTALLY_FAKE=1).
  await page.goto("/login");
  await page.getByLabel("Email").fill("e2e@anigate.local");
  await page.getByLabel("Password").fill("password-e2e");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("e2e@anigate.local");

  // Home.
  await page.goto("/");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Ricerca.
  await page.goto("/search?q=Frieren");
  const first = page.getByTestId("media-card").first();
  await expect(first).toContainText(/Frieren/i);

  // Scheda e apertura del primo episodio.
  await first.click();
  await expect(page).toHaveURL(/\/anime\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByTestId("detail-watch").click();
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
