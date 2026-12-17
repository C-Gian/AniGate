import type { Page } from "@playwright/test";
import { expect, signIn, test, userMenu, watchPage } from "./fixtures";

/**
 * Task 009: X di "Continue watching", Info del carousel senza autoplay, barra
 * di ricerca che segue l'URL, cambio lingua IT/EN, "Load more" dello
 * schedule. Ogni test usa il proprio account; il guard di fixtures.ts
 * controlla che il browser parli solo con localhost e che la CSP non blocchi nulla.
 */

const QUERY = "Frieren";

/** Guarda qualche secondo dell'episodio 1 del primo risultato e mette in pausa (salva il progresso). */
async function watchFirstResult(page: Page): Promise<void> {
  await page.goto(`/search?q=${QUERY}`);
  await page.getByTestId("media-card").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
  const video = page.getByTestId("player");
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(3);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await expect(page.getByTestId("player-box")).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });
}

/** Home con la sezione "Continue watching" già arrivata (righe o stato vuoto). */
async function openHome(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("continue-item").or(page.getByText("You haven't started any episode yet.")).first().waitFor();
}

test("continue watching: la X toglie il titolo solo da lì; riguardandolo ricompare", async ({ page, browser }) => {
  await signIn(page, "e2e-hide");
  await watchFirstResult(page);
  await openHome(page);
  const item = page.getByTestId("continue-item");
  await expect(item).toHaveCount(1);
  const remove = item.getByTestId("continue-remove");

  // In alto a destra, visibile al passaggio del mouse.
  await page.mouse.move(0, 0);
  await expect.poll(() => remove.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await item.hover();
  await expect.poll(() => remove.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  const itemBox = await item.boundingBox();
  const xBox = await remove.boundingBox();
  expect(itemBox && xBox && xBox.x > itemBox.x + itemBox.width / 2 && xBox.y < itemBox.y + 40).toBe(true);
  await expect(remove).toHaveAccessibleName(/^Remove .+ from Continue watching$/);

  // Sui dispositivi touch la X è sempre visibile.
  const touch = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 915 } });
  const phone = await touch.newPage();
  const checkPhone = watchPage(phone);
  await signIn(phone, "e2e-hide");
  await openHome(phone);
  await expect.poll(() => phone.getByTestId("continue-remove").first().evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  checkPhone();
  await touch.close();

  // Clic sulla X: sparisce subito e resta via dopo il ricaricamento.
  await remove.click();
  await expect(item).toHaveCount(0);
  await openHome(page);
  await expect(page.getByTestId("continue-item")).toHaveCount(0);

  // Solo da "Continue watching": cronologia e progresso restano.
  await userMenu(page, "History");
  await expect(page.getByTestId("history-row")).toHaveCount(1);

  // Riguardando un episodio del titolo ricompare.
  await watchFirstResult(page);
  await openHome(page);
  await expect(page.getByTestId("continue-item")).toHaveCount(1);
});

test("carousel: Info apre la card info senza far partire il player; Play invariato", async ({ page }) => {
  await signIn(page, "e2e-info");
  await page.goto("/");
  const hero = page.getByTestId("hero");
  const play = hero.getByRole("link", { name: "Play" }).first();
  const playHref = (await play.getAttribute("href")) ?? "";
  expect(playHref).toMatch(/^\/watch\/\d+\/\d+$/);

  // Info: stessa pagina del titolo, scorsa fino alla card info, video fermo (autoplay acceso nelle preferenze).
  await hero.getByRole("link", { name: "Info" }).first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/\d+\?info=1(#info)?$/);
  const info = page.getByTestId("info-card");
  await expect(info).toBeInViewport();
  const video = page.getByTestId("player");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2_000);
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused && v.currentTime === 0)).toBe(true);
  // La preferenza non cambia: l'interruttore Auto play resta acceso.
  await expect(page.getByTestId("player-options").getByRole("switch", { name: "Auto play" })).toBeChecked();

  // Play: pagina normale, senza parametro.
  await page.goto("/");
  await page.getByTestId("hero").getByRole("link", { name: "Play" }).first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/\d+$/);
});

test("barra di ricerca: mostra la q su /search, si svuota uscendo e aprendo un risultato", async ({ page }) => {
  await signIn(page, "e2e-searchbar");
  const box = page.getByRole("combobox", { name: "Search anime" });
  const menu = page.getByTestId("search-suggestions");

  // Su /search il campo mostra la q corrente (anche aprendo l'URL direttamente).
  await page.goto(`/search?q=${QUERY}`);
  await expect(box).toHaveValue(QUERY);
  await page.getByLabel("Text", { exact: true }).fill("One Piece");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=One\+Piece|q=One%20Piece/);
  await expect(box).toHaveValue("One Piece");

  // Uscendo da /search si svuota e il menu si chiude.
  await box.fill(QUERY);
  await expect(menu).toBeVisible();
  await page.getByRole("link", { name: "AniStream, home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(box).toHaveValue("");
  await expect(menu).toHaveCount(0);

  // Indietro su /search: di nuovo la q dell'URL.
  await page.goBack();
  await expect(page).toHaveURL(/\/search\?/);
  await expect(box).toHaveValue("One Piece");

  // Aprendo un risultato dal menu istantaneo (clic) il campo si svuota.
  await page.goto("/");
  await box.fill(QUERY);
  const option = page.getByRole("listbox", { name: "Results" }).getByRole("option").first();
  await option.click();
  await expect(page).toHaveURL(/\/watch\/\d+\/\d+$/);
  await expect(box).toHaveValue("");
  await expect(menu).toHaveCount(0);
});

test("lingua: inglese di default, passaggio a italiano e ritorno dalle Impostazioni", async ({ page }) => {
  await signIn(page, "e2e-lang");
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  const select = page.getByTestId("language-select");
  await expect(select).toHaveValue("en");

  await select.selectOption("it");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preferenze salvate." })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "it");
  await expect(page.getByRole("heading", { name: "Impostazioni", exact: true })).toBeVisible();

  // Resta dopo il ricaricamento e vale per tutta l'app (testi, date e numeri; i dati AniList no).
  await page.reload();
  await expect(page.getByTestId("language-select")).toHaveValue("it");
  await page.goto("/");
  await expect(page.getByRole("combobox", { name: "Cerca anime" })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="h-schedule"]').getByRole("tab").first()).toContainText("Oggi");
  await page.goto("/search?sort=POPULARITY_DESC");
  await expect(page.getByTestId("results-count")).toHaveText(/^oltre [\d.]+ titoli$/);

  await page.goto("/settings");
  await page.getByTestId("language-select").selectOption("en");
  await page.getByRole("button", { name: "Salva preferenze" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preferences saved." })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("schedule: prime 10 per giorno, poi Load more a blocchi di 10", async ({ page }) => {
  await signIn(page, "e2e-schedule");
  await page.goto("/");
  const schedule = page.locator('section[aria-labelledby="h-schedule"]');
  await expect(schedule.getByRole("tab")).toHaveCount(7);

  // Al primo caricamento ogni giorno ha al massimo 10 righe; si cerca un giorno con "Load more".
  let withMore = -1;
  for (let i = 0; i < 7; i++) {
    await schedule.getByRole("tab").nth(i).click();
    const panel = schedule.getByRole("tabpanel");
    await expect(panel.getByTestId("schedule-item").or(panel.getByText("No episodes on this day."))).not.toHaveCount(0);
    expect(await panel.getByTestId("schedule-item").count()).toBeLessThanOrEqual(10);
    if (withMore < 0 && (await panel.getByTestId("schedule-more").count()) > 0) withMore = i;
  }
  if (withMore < 0) {
    // Fixture vecchie (o giorni con poche uscite): nessun giorno oltre 10.
    test.info().annotations.push({ type: "fixture", description: "schedule: nessun giorno con più di 10 uscite nelle fixture" });
    return;
  }
  await schedule.getByRole("tab").nth(withMore).click();
  const panel = schedule.getByRole("tabpanel");
  const rows = panel.getByTestId("schedule-item");
  await expect(rows).toHaveCount(10);
  const more = panel.getByTestId("schedule-more");
  const left = Number((await more.textContent())?.match(/\((\d+) left\)/)?.[1]);
  expect(left).toBeGreaterThan(0);
  // Si confrontano i titoli (lo stato "in 2h 3m" scorre col tempo).
  const titles = panel.getByTestId("schedule-item").locator("a");
  const firstTen = await titles.allTextContents();
  await more.click();
  await expect(rows).toHaveCount(10 + Math.min(10, left));
  // Le prime 10 restano le stesse e in cima; ogni riga ha l'ora.
  expect((await titles.allTextContents()).slice(0, 10)).toEqual(firstTen);
  for (const time of await panel.locator("li time").allTextContents()) expect(time).toMatch(/^\d{2}:\d{2}$/);
  if (left > 10) await expect(more).toContainText(`(${left - 10} left)`);
  else await expect(more).toHaveCount(0);
});
