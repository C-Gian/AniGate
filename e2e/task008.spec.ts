import { expect, showPlayerControls, signIn, test } from "./fixtures";

/**
 * Task 008: ricerca istantanea dell'header, player (controlli e sorgenti in
 * sovraimpressione, riga opzioni con lo stato in lista) e cache del router.
 * Il guard di fixtures.ts controlla che il browser parli solo con localhost.
 */

const QUERY = "Frieren";

test("ricerca istantanea: menu dei risultati, frecce, Invio, Esc", async ({ page }) => {
  await signIn(page, "e2e-instant");
  await page.goto("/");
  const suggestCalls: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/api/search/suggest") suggestCalls.push(url.searchParams.get("q") ?? "");
  });

  const box = page.getByRole("combobox", { name: "Cerca anime" });
  const menu = page.getByTestId("search-suggestions");
  const options = page.getByRole("listbox", { name: "Risultati" }).getByRole("option");

  // Un solo carattere: niente menu, nessuna richiesta.
  await box.fill("F");
  await page.waitForTimeout(600);
  await expect(menu).toHaveCount(0);
  expect(suggestCalls).toEqual([]);

  // Scrivendo: una sola richiesta dopo la pausa (debounce ~250 ms), poi il menu con poster, titolo, anno/formato.
  await box.fill("");
  await box.pressSequentially(QUERY, { delay: 40 });
  await expect(options.first()).toBeVisible();
  expect(suggestCalls).toEqual([QUERY]);
  const count = await options.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(8);
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await expect(options.first().locator("img")).toHaveAttribute("src", /^\/(_next\/image\?|cover-placeholder\.svg)/);
  await expect(options.first()).toContainText(/\d{4}|TV|Film|OVA|ONA|Special/);

  // Frecce: l'opzione evidenziata è quella attiva della combobox.
  await box.press("ArrowDown");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await expect(box).toHaveAttribute("aria-activedescendant", (await options.first().getAttribute("id")) ?? "");
  if (count > 1) {
    await box.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await box.press("ArrowUp");
  }
  await expect(options.first()).toHaveAttribute("aria-selected", "true");

  // Esc chiude il menu e non cambia pagina.
  await box.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(/\/$/);

  // Invio su un risultato evidenziato apre il titolo (scheda → pagina /watch).
  await box.press("ArrowDown");
  await expect(options.first()).toBeVisible();
  await box.press("ArrowDown");
  const chosen = ((await options.first().locator("span.truncate").textContent()) ?? "").trim();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/watch\/\d+\/\d+$/);
  await expect(page.getByRole("complementary", { name: "Scheda" }).getByRole("heading", { level: 1 })).toHaveText(chosen);
  // Stesso testo: risultati già in memoria, nessuna nuova richiesta.
  expect(suggestCalls).toEqual([QUERY]);

  // Invio senza selezione: ricerca completa su /search, come prima.
  await page.goto("/");
  await box.fill(QUERY);
  await expect(options.first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${QUERY}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Risultati per "${QUERY}"`);
  await expect(page.getByTestId("media-card").first()).toBeVisible();
  await expect(menu).toHaveCount(0);
});

test("player: niente 85 s né screenshot, sorgenti e controlli a scomparsa, riga opzioni con lo stato in lista", async ({ page }) => {
  await signIn(page, "e2e-player8");
  // Home visitata prima: resta nella cache del router (task 008).
  await page.goto("/");
  await expect(page.getByTestId("hero-title").first()).toBeVisible();
  const box = page.getByRole("combobox", { name: "Cerca anime" });
  await box.fill(QUERY);
  await box.press("Enter");
  await page.getByTestId("media-card").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);

  const player = page.getByTestId("player-box");
  const video = page.getByTestId("player");
  await expect(video).toBeVisible();

  // Tolti: "salta 85 s", screenshot, riga dei tasti e "Posizione salvata".
  await expect(page.getByRole("button", { name: /Salta 85|Screenshot/ })).toHaveCount(0);
  await expect(page.getByText(/^Tasti:/)).toHaveCount(0);
  await expect(page.getByText(/Posizione salvata|Ripresa da/)).toHaveCount(0);

  // Sorgenti: solo dentro il player, in alto a sinistra.
  await expect(page.getByTestId("source-selector")).toHaveCount(1);
  const sources = player.getByTestId("source-selector");
  await expect(sources.getByRole("link", { name: "Sorgente 1" })).toHaveAttribute("aria-current", "true");
  const playerBox = await player.boundingBox();
  const sourcesBox = await sources.getByRole("list", { name: "Sorgenti" }).boundingBox();
  expect(playerBox && sourcesBox).toBeTruthy();
  if (playerBox && sourcesBox) {
    expect(sourcesBox.x - playerBox.x).toBeLessThan(40);
    expect(sourcesBox.y - playerBox.y).toBeLessThan(70);
  }

  // Riga opzioni sottile: tre toggle piccoli e lo stato in lista. Auto play e Auto next
  // spenti: lo stream mock dura 20 s e a fine episodio si passerebbe al 2.
  const row = page.getByTestId("player-options");
  for (const t of ["Auto play", "Auto next", "Auto skip"]) await expect(row.getByRole("switch", { name: t })).toBeVisible();
  expect((await row.boundingBox())?.height ?? 99).toBeLessThanOrEqual(48);
  for (const t of ["Auto play", "Auto next"]) {
    const sw = row.getByRole("switch", { name: t });
    if (await sw.isChecked()) await sw.click();
    await expect(sw).not.toBeChecked();
  }
  const listState = row.getByTestId("player-list-state");
  await expect(listState).toHaveText(/Aggiungi alla lista/);
  await listState.click();
  for (const l of ["Watching", "Completed", "Dropped", "Planned"]) await expect(page.getByRole("menuitemradio", { name: l })).toBeVisible();
  await page.getByRole("menuitemradio", { name: "Completed" }).click();
  await expect(listState).toContainText("Completed");
  // Stessa logica della watchlist: anche il menu della scheda lo vede.
  await expect(page.getByRole("complementary", { name: "Scheda" }).getByTestId("add-to-list")).toContainText("Completed");
  await listState.click();
  await page.getByRole("menuitem", { name: "Rimuovi dalla lista" }).click();
  await expect(listState).toHaveText(/Aggiungi alla lista/);

  // Controlli e sorgenti: visibili col mouse sul video, nascosti dopo 3 s di riproduzione senza mouse.
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await page.mouse.move(0, 0);
  await expect(player).toHaveAttribute("data-controls", "hidden", { timeout: 6_000 });
  await expect.poll(() => sources.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await showPlayerControls(page);
  await expect.poll(() => sources.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

  // Il tasto "s" non salta più 85 s; le altre scorciatoie funzionano ancora.
  await page.mouse.move(0, 0);
  await page.locator("body").press("k");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect(player).toHaveAttribute("data-controls", "visible");
  const before = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
  await page.locator("body").press("s");
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeLessThan(before + 1);
  await expect(page.getByRole("button", { name: /^Play \(k\)$/ })).toBeVisible();

  // Progresso salvato in pausa; tornando alla home dal logo (cache del router) "Continua a guardare" è aggiornato.
  await expect(player).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });
  await page.getByRole("link", { name: "AniStream, home" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("continue-item").first()).toContainText("Ep. 1");
});
