import type { Page, Request } from "@playwright/test";
import { expect, showPlayerControls, signIn, test, userMenu } from "./fixtures";

/**
 * Task 006: elementi delle pagine (struttura). Ogni test usa il proprio
 * account, così non dipende dall'ordine; il guard di fixtures.ts controlla
 * comunque che il browser parli solo con localhost e che la CSP non blocchi nulla.
 * Task 009: interfaccia in inglese di default; niente footer né breadcrumb,
 * profilo e modifica nella stessa pagina, password in Impostazioni.
 */

/** One Piece: titolo lungo (oltre 1000 episodi su AniList → mock con lo stesso numero). */
const LONG_ANIME = 21;

/** Parole di elementi "community" che non devono esserci (criterio di accettazione). */
/** In registrazione delle fixture AniList è reale e lento (30 richieste/min). */
const RECORDING = process.env.ANILIST_RECORD === "1";

const COMMUNITY = /\b(Community|Discord|Forum|Comments|Chat|Friends|Achievements?|Share)\b/;

async function topOf(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`non visibile: ${selector}`);
  return box.y;
}

test("home: sezioni nell'ordine giusto, con dati reali", async ({ page }) => {
  await signIn(page, "e2e-home");
  await page.goto("/");

  // 1. Hero carousel.
  const hero = page.getByTestId("hero");
  await expect(hero.getByTestId("hero-title")).not.toBeEmpty();
  await expect(hero.getByRole("link", { name: "Play" })).toHaveAttribute("href", /^\/watch\/\d+\/\d+$/);
  // Task 009: Info porta alla card info senza autoplay; niente etichetta "Inizia/Riprendi episodio N".
  await expect(hero.getByRole("link", { name: "Info" })).toHaveAttribute("href", /^\/anime\/\d+\?info=1$/);
  await expect(hero.getByTestId("add-to-list")).toContainText("Add to list");
  await expect(hero.getByTestId("hero-episode")).toHaveCount(0);
  await expect(hero).not.toContainText(/(Start|Resume|Inizia|Riprendi) episod/i);
  // Col puntatore sopra lo scorrimento automatico si ferma; frecce e indicatori cambiano slide.
  await hero.hover();
  const before = await hero.getByTestId("hero-title").textContent();
  await hero.getByRole("button", { name: "Next" }).click();
  await expect(hero.getByTestId("hero-title")).not.toHaveText(before ?? "");
  const dot = hero.getByRole("button", { name: /^Go to 2: / });
  const dotTitle = ((await dot.getAttribute("aria-label")) ?? "").replace(/^Go to 2: /, "");
  await dot.click();
  await expect(hero.getByTestId("hero-title")).toHaveText(dotTitle);
  await expect(dot).toHaveAttribute("aria-current", "true");
  // Il banner passa da next/image: percorso locale (/_next/image, o il segnaposto SVG delle fixture).
  await expect(hero.locator("img").first()).toHaveAttribute("src", /^\/(_next\/image\?|cover-placeholder\.svg)/);

  // 3. Trending now: riga orizzontale con card complete e "See all".
  const trending = page.locator('section[aria-labelledby="h-trending"]');
  const card = trending.getByTestId("media-card").first();
  await expect(card).toHaveAttribute("href", /^\/anime\/\d+$/);
  await expect(card.getByTestId("score")).toBeVisible();
  await expect(card.locator("img")).toBeVisible();
  // Task 009: niente icona elenco accanto al numero di episodi.
  await expect(card.locator("svg.lucide-list")).toHaveCount(0);

  // 4. Discover (3 schede) a sinistra, Top anime 1-10 (3 schede) a destra.
  const discover = page.locator('section[aria-labelledby="h-discover"]');
  for (const tab of ["Season", "Popular", "Top rated"]) await expect(discover.getByRole("tab", { name: tab })).toBeVisible();
  await expect(discover.getByTestId("media-card").first()).toBeVisible();
  await discover.getByRole("tab", { name: "Top rated" }).click();
  await expect(discover.getByTestId("discover-more")).toHaveAttribute("href", "/search?sort=SCORE_DESC");
  const top = page.locator('section[aria-labelledby="h-top"]');
  // Task 009: titolo di sezione vero, più grande delle schede; schede e classifica nello stesso blocco.
  await expect(top.getByRole("heading", { name: "Top anime" })).toBeVisible();
  const topBlock = top.getByTestId("top-anime");
  for (const tab of ["Today", "Week", "All time"]) await expect(topBlock.getByRole("tab", { name: tab })).toBeVisible();
  const headingSize = await top.getByRole("heading", { name: "Top anime" }).evaluate((h) => parseFloat(getComputedStyle(h).fontSize));
  const tabSize = await topBlock.getByRole("tab", { name: "Today" }).evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
  expect(headingSize).toBeGreaterThan(tabSize);
  await topBlock.getByRole("tab", { name: "All time" }).click();
  await expect(topBlock.getByRole("tabpanel").getByTestId("top-item")).toHaveCount(10);
  // Righe basse (circa 2/3 delle 92 px di prima) con il titolo su una riga.
  const row = topBlock.getByTestId("top-item").first();
  expect((await row.boundingBox())?.height ?? 999).toBeLessThanOrEqual(66);
  await expect(row.locator("svg.lucide-list")).toHaveCount(0);
  await topBlock.getByRole("tab", { name: "Week" }).click();
  await expect(top.getByRole("tabpanel").getByTestId("top-item").first()).toBeVisible();
  const discoverBox = await discover.boundingBox();
  const topBox = await top.boundingBox();
  expect(topBox && discoverBox && topBox.x > discoverBox.x).toBe(true);

  // 5. Schedule: 7 giorni da oggi, ora locale, "Released" o countdown (Load more: task009.spec.ts).
  const schedule = page.locator('section[aria-labelledby="h-schedule"]');
  await expect(schedule.getByRole("tab")).toHaveCount(7);
  await expect(schedule.getByRole("tab").first()).toContainText("Today");
  let found = false;
  for (let i = 0; i < 7 && !found; i++) {
    await schedule.getByRole("tab").nth(i).click();
    found = (await schedule.getByRole("tabpanel").getByTestId("schedule-item").count()) > 0;
  }
  if (found) {
    const item = schedule.getByRole("tabpanel").getByTestId("schedule-item").first();
    await expect(item.locator("time")).toHaveText(/^\d{2}:\d{2}$/);
    await expect(item).toContainText(/Episode \d+/);
    await expect(item.getByTestId("schedule-status")).toHaveText(/^(Released|in (\d+d ?)?(\d+h ?)?(\d+m)?)$/);
  } else {
    // Le fixture AniList sono una foto del giorno in cui sono state registrate: passata
    // una settimana le uscite non cadono più nei 7 giorni da oggi (pnpm fixtures:record le rinnova).
    await expect(schedule.getByRole("tabpanel")).toContainText("No episodes on this day.");
    test.info().annotations.push({ type: "fixture", description: "schedule: fixture più vecchie di 7 giorni, giorni vuoti" });
  }

  // 6. Coming soon con badge "Soon".
  const coming = page.locator('section[aria-labelledby="h-coming"]');
  await expect(coming.getByTestId("card-badge").first()).toHaveText("Soon");

  // 7. Task 009: niente footer; i suoi link restano raggiungibili da "See all" e dalla ricerca.
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Footer" })).toHaveCount(0);
  await expect(coming.getByRole("link", { name: "See all →" })).toBeVisible();

  // Ordine dall'alto in basso.
  const ys = [
    await topOf(page, '[data-testid="hero"]'),
    await topOf(page, 'section[aria-labelledby="h-continue"]'),
    await topOf(page, 'section[aria-labelledby="h-trending"]'),
    await topOf(page, 'section[aria-labelledby="h-discover"]'),
    await topOf(page, 'section[aria-labelledby="h-schedule"]'),
    await topOf(page, 'section[aria-labelledby="h-coming"]'),
  ];
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);

  // Nessun elemento community.
  expect(await page.locator("body").innerText()).not.toMatch(COMMUNITY);

  // "See all" apre la ricerca con i filtri impostati.
  await trending.getByRole("link", { name: "See all →" }).click();
  await expect(page).toHaveURL(/\/search\?sort=TRENDING_DESC$/);
  await expect(page.getByLabel("Sort", { exact: true })).toHaveValue("TRENDING_DESC");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Ex link del footer "Film": filtro Formato della ricerca.
  await page.getByLabel("Format", { exact: true }).selectOption("MOVIE");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/format=MOVIE/);
  await expect(page.getByLabel("Format", { exact: true })).toHaveValue("MOVIE");
});

test("ricerca: '/', filtri, risultati e paginazione vera nell'URL", async ({ page }) => {
  await signIn(page, "e2e-search");
  await page.goto("/");

  // "/" mette a fuoco la ricerca globale dell'header.
  await page.locator("body").press("/");
  const global = page.getByRole("combobox", { name: "Search anime" });
  await expect(global).toBeFocused();
  await global.fill("Frieren");
  await global.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Frieren$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText('Results for "Frieren"');
  await expect(page.getByTestId("results-count")).toHaveText(/\d+ titles?$/);

  // Filtri presenti.
  for (const l of ["Text", "Format", "Year", "Season", "Status", "Tag", "Studio", "Sort"]) await expect(page.getByLabel(l, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/search");

  // Paginazione: ordinamento per popolarità, 24 per pagina.
  await page.goto("/search?sort=POPULARITY_DESC");
  await expect(page.getByTestId("media-card")).toHaveCount(24);
  await expect(page.getByTestId("results-count")).toHaveText(/^over [\d,]+ titles$/);
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
  const firstTitle = await page.getByTestId("media-card").first().textContent();
  await pages.getByRole("link", { name: "Page 2" }).click();
  await expect(page).toHaveURL(/sort=POPULARITY_DESC&page=2$/);
  await expect(pages.getByRole("link", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("media-card")).toHaveCount(24);
  await expect(page.getByTestId("media-card").first()).not.toHaveText(firstTitle ?? "");
  await pages.getByRole("link", { name: "Next →" }).click();
  await expect(page).toHaveURL(/page=3$/);
  await pages.getByRole("link", { name: "← Previous" }).click();
  await expect(page).toHaveURL(/page=2$/);
  // Lo stato è nell'URL: ricaricando si resta lì.
  await page.reload();
  await expect(pages.getByRole("link", { name: "Page 2" })).toHaveAttribute("aria-current", "page");

  // Generi come chip multipli.
  await page.goto("/search");
  const genres = page.getByRole("group", { name: "Genres" });
  await genres.getByText("Action", { exact: true }).click();
  await genres.getByText("Comedy", { exact: true }).click();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/genre=Action&genre=Comedy/);
  await expect(page.getByRole("checkbox", { name: "Action" })).toBeChecked();
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Studio: modalità esclusiva con avviso.
  await page.goto("/search?studio=Madhouse");
  await expect(page.getByRole("note")).toContainText("Anime by the studio");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Lettera A-Z/#: catalogo locale, con avviso.
  await page.goto("/search");
  await page.getByRole("navigation", { name: "Title initial" }).getByRole("link", { name: "F", exact: true }).click();
  await expect(page).toHaveURL(/letter=F/);
  await expect(page.getByRole("note")).toContainText("local catalogue");
  await expect(page.getByTestId("results-count")).toHaveText(/^[\d,]+ titles?$/);
});

test("scheda/player con molti episodi: 3 colonne, griglia a blocchi, riquadri stagioni", async ({ page }) => {
  test.setTimeout(RECORDING ? 900_000 : 180_000);
  await signIn(page, "e2e-long");
  await page.goto(`/anime/${LONG_ANIME}`);
  await expect(page).toHaveURL(new RegExp(`/watch/${LONG_ANIME}/1$`));

  // Task 009: niente breadcrumb. Scheda: copertina con i box informativi sotto, a destra titolo, sinossi, stagioni e generi.
  await expect(page.getByRole("navigation", { name: /Breadcrumb|Percorso/ })).toHaveCount(0);
  const info = page.getByRole("complementary", { name: "Title info" });
  await expect(info.getByRole("heading", { level: 1 })).toContainText("ONE PIECE", { ignoreCase: true });
  await expect(info.getByTestId("format-badge")).toHaveText("TV");
  await expect(info.getByTestId("status-badge")).not.toBeEmpty();
  await expect(info.getByTestId("current-episode")).toHaveText("Watching: episode 1");
  const facts = info.getByTestId("info-facts");
  for (const k of ["Release", "Episodes", "Score", "Favorites", "Studio", "Duration"]) await expect(facts.getByText(k, { exact: true })).toBeVisible();
  const cover = await info.locator("img").first().boundingBox();
  const factsBox = await facts.boundingBox();
  const title = await info.getByRole("heading", { level: 1 }).boundingBox();
  expect(cover && factsBox && title && factsBox.y > cover.y && title.x > cover.x).toBe(true);
  await expect(info.getByRole("list", { name: "Genres" }).getByRole("listitem").first()).toBeVisible();
  // Task 009: menu watchlist e prossimo episodio non più nella scheda: il menu resta nella riga sotto il player.
  await expect(info.getByTestId("add-to-list")).toHaveCount(0);
  await expect(info.getByText(/Next episode/)).toHaveCount(0);
  await expect(page.getByTestId("add-to-list")).toHaveCount(0);
  await expect(page.getByTestId("player-options").getByTestId("player-list-state")).toBeVisible();
  // One Piece è in corso: "Next episode: dd/MM/yyyy - HH:mm" accanto al menu.
  await expect(page.getByTestId("next-episode")).toHaveText(/^Next episode: \d{2}\/\d{2}\/\d{4} - \d{2}:\d{2}$/);

  // Player con controlli, toggle, sorgenti (task 008: niente "salta 85 s" né screenshot, sorgenti dentro il player).
  await expect(page.getByTestId("player")).toBeVisible();
  await showPlayerControls(page);
  await expect(page.getByTestId("play-toggle")).toHaveAttribute("aria-label", /^(Play|Pause) \(k\)$/);
  for (const name of ["Back 10 seconds (←)", "Forward 10 seconds (→)", "Settings", "Picture-in-picture (p)", "Full screen (f)"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  for (const name of [/Skip 85|Salta 85/, /Screenshot/]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Volume" })).toBeVisible();
  await expect(page.getByTestId("player-time")).toBeVisible();
  for (const t of ["Auto play", "Auto next", "Auto skip"]) await expect(page.getByRole("switch", { name: t })).toBeVisible();
  await expect(page.getByTestId("player-box").getByTestId("source-selector")).toContainText("Episode not working? Try another source.");
  await expect(page.getByTestId("source-selector").getByRole("link", { name: "Source 1" })).toHaveAttribute("aria-current", "true");

  // Episodi: oltre 100 episodi → griglia a blocchi, selettore, ricerca per numero, toggle.
  const panel = page.getByTestId("episode-panel");
  await expect(panel).toHaveAttribute("data-view", "grid");
  const total = Number((await panel.getByRole("heading").textContent())?.match(/\((\d+)\)/)?.[1]);
  expect(total).toBeGreaterThan(1000);
  await expect(panel.getByTestId("episode-link")).toHaveCount(100);
  await expect(panel.getByTestId("episode-link").first()).toHaveAttribute("aria-current", "page");
  await panel.getByLabel("Episode block").selectOption({ label: "101-200" });
  await expect(panel.getByTestId("episode-link").first()).toHaveText("101");
  await panel.getByRole("button", { name: "List view" }).click();
  await expect(panel).toHaveAttribute("data-view", "list");
  await expect(panel.getByTestId("episode-link").first()).toContainText("101");
  await panel.getByRole("button", { name: "Grid view" }).click();
  await panel.getByLabel("Find episode by number").fill("1050");
  await panel.getByRole("button", { name: "Go", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/watch/${LONG_ANIME}/1050$`));
  await expect(info.getByTestId("current-episode")).toHaveText("Watching: episode 1050");
  await expect(page.getByTestId("episode-panel").getByRole("link", { name: "1050", exact: true })).toHaveAttribute("aria-current", "page");

  // Layout del task 007: player ed episodi affiancati, scheda a tutta larghezza sotto il player.
  const player = await page.getByTestId("player").boundingBox();
  const episodes = await page.getByTestId("episode-panel").boundingBox();
  const card = await info.boundingBox();
  expect(player && episodes && card && player.x < episodes.x && card.y >= player.y + player.height).toBe(true);

  // Task 009: stagioni e correlati come riquadri nella scheda (sotto la sinossi), in streaming;
  // la vecchia sezione non c'è più. Il titolo attuale è evidenziato; sotto la scheda i consigliati.
  const seasons = info.getByTestId("seasons");
  await expect(seasons).toBeVisible({ timeout: RECORDING ? 600_000 : 120_000 });
  expect(await seasons.getByTestId("season-tile").count()).toBeGreaterThan(1);
  await expect(seasons.locator('[aria-current="true"]')).toHaveCount(1);
  await expect(seasons.locator('[aria-current="true"]')).toHaveAttribute("href", `/anime/${LONG_ANIME}`);
  await expect(page.getByTestId("franchise")).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="w-franchise"]')).toHaveCount(0);
  const recs = await topOf(page, 'section[aria-labelledby="w-recs"]');
  expect(recs).toBeGreaterThan(await topOf(page, '[data-testid="info-card"]'));
  expect(await page.locator("body").innerText()).not.toMatch(COMMUNITY);
});

/** PNG 64×48 generato nel browser di test (non passa dall'app). */
async function samplePng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 48;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#3a7";
      ctx.fillRect(0, 0, 64, 48);
    }
    return c.toDataURL("image/png").split(",")[1];
  });
  return Buffer.from(base64, "base64");
}

test("profilo: intestazione, contatori, liste, activity, modifica nella stessa pagina; l'immagine resta nel browser", async ({ page }) => {
  await signIn(page, "e2e-profile");

  // Un titolo in Planned e un episodio visto oltre l'80%.
  await page.goto("/search?q=Frieren");
  await page.getByTestId("media-card").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
  await page.getByTestId("player-list-state").click();
  await page.getByRole("menuitemradio", { name: "Planned" }).click();
  await expect(page.getByTestId("player-list-state")).toContainText("Planned");
  const video = page.getByTestId("player");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration || 0), { timeout: 20_000 }).toBeGreaterThan(0);
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    v.currentTime = v.duration * 0.9;
    await v.play().catch(() => undefined);
    v.pause();
  });
  await expect(page.getByTestId("player-box")).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });

  // Task 009: niente voce "Modifica profilo" nel menu né pulsante nella pagina.
  await page.getByTestId("user-menu").click();
  await expect(page.getByRole("menuitem", { name: /Edit profile|Modifica profilo/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await userMenu(page, "Profile");
  await expect(page.getByTestId("profile-name")).toHaveText("e2e-profile");
  await expect(page.getByText(/^Joined on /)).toBeVisible();
  await expect(page.getByRole("link", { name: /Edit profile|Modifica profilo/ })).toHaveCount(0);
  await expect(page.getByTestId("avatar").first()).toHaveText("E");
  await expect(page.getByTestId("count-planning")).toHaveText("1");
  await expect(page.getByTestId("count-watching")).toHaveText("0");
  await expect(page.getByTestId("count-episodes")).toHaveText("1");
  await expect(page.getByRole("list", { name: "Legend" })).toContainText("Planned 1");

  // Liste a schede con tabella, ricerca, ordinamento e opzione notifiche della lista.
  for (const l of ["Watching", "Completed", "Dropped", "Planned"]) await expect(page.getByRole("tab", { name: new RegExp(`^${l} \\(`) })).toBeVisible();
  await page.getByRole("tab", { name: /^Planned/ }).click();
  const tabPanel = page.getByRole("tabpanel");
  await expect(tabPanel.getByTestId("watchlist-row")).toHaveCount(1);
  for (const h of ["#", "Cover", "Title", "AniList score", "Type", "Episodes", "Year"]) await expect(tabPanel.getByRole("columnheader", { name: h, exact: true })).toBeVisible();
  const notify = tabPanel.getByRole("switch", { name: /Get notifications for the items in this list/ });
  await expect(notify).toBeChecked();
  await notify.click();
  await expect(notify).not.toBeChecked();
  await page.getByLabel("Search the list").fill("zzzz");
  await expect(tabPanel.getByTestId("watchlist-row")).toHaveCount(0);
  await page.getByLabel("Search the list").fill("");
  await page.getByLabel("Sort by").selectOption("score");
  await page.getByRole("button", { name: /Descending order/ }).click();
  await expect(page.getByRole("button", { name: /Ascending order/ })).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: /^Planned/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Get notifications/ })).not.toBeChecked();
  await page.getByRole("tab", { name: /^Completed/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Get notifications/ })).not.toBeChecked();
  await page.getByRole("tab", { name: /^Watching/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Get notifications/ })).toBeChecked();

  // Activity calendar: 60 settimane × 7 righe, oggi con 1 episodio, tooltip.
  await expect(page.getByTestId("activity-total")).toHaveText("1 episode in the last 60 weeks");
  const calendar = page.getByTestId("activity-calendar");
  await expect(calendar.getByRole("row")).toHaveCount(60);
  const day = calendar.locator('[data-count="1"]');
  await expect(day).toHaveCount(1);
  await day.hover();
  await expect(page.getByRole("tooltip")).toContainText("1 episode");

  // Nick in linea: matita, Esc annulla, Invio salva (stesse validazioni).
  await page.getByRole("button", { name: "Edit nickname" }).click();
  const nameField = page.getByLabel("Display name", { exact: true });
  await nameField.fill("Da scartare");
  await nameField.press("Escape");
  await expect(page.getByTestId("profile-name")).toHaveText("e2e-profile");
  await page.getByRole("button", { name: "Edit nickname" }).click();
  await nameField.fill("   ");
  await nameField.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "The display name cannot be empty." })).toBeVisible();
  await nameField.fill("Zeta Profilo");
  await nameField.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Name updated." })).toBeVisible();
  await expect(page.getByTestId("profile-name")).toHaveText("Zeta Profilo");
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveText("Z");
  // ✓ salva come Invio, ✕ annulla come Esc.
  await page.getByRole("button", { name: "Edit nickname" }).click();
  await nameField.fill("Zeta Due");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("profile-name")).toHaveText("Zeta Profilo");
  await page.getByRole("button", { name: "Edit nickname" }).click();
  await nameField.fill("Zeta Profilo 2");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByTestId("profile-name")).toHaveText("Zeta Profilo 2");

  // Immagine profilo: clic sull'avatar (matita), solo IndexedDB, nessuna richiesta la porta al server.
  const sent: Request[] = [];
  const onRequest = (r: Request) => {
    if (r.method() !== "GET") sent.push(r);
  };
  page.on("request", onRequest);
  const png = await samplePng(page);
  const editor = page.getByTestId("avatar-editor");
  await expect(editor.getByRole("button", { name: "Remove image" })).toHaveCount(0);
  await editor.getByLabel("Choose profile image").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("status").filter({ hasText: "Image saved in this browser." })).toBeVisible();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveAttribute("data-has-image", "true");
  await expect(page.getByRole("banner").getByTestId("avatar").locator("img")).toHaveAttribute("src", /^data:image\/(webp|png);base64,/);
  await page.reload();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveAttribute("data-has-image", "true");
  await expect(page.getByTestId("avatar-editor").getByTestId("avatar")).toHaveAttribute("data-has-image", "true");
  page.off("request", onRequest);
  for (const r of sent) {
    const body = r.postDataBuffer();
    if (!body) continue;
    const text = body.toString("latin1");
    expect(text, `${r.method()} ${r.url()}`).not.toMatch(/data:image|RIFF|WEBP|\x89PNG|me\.png/);
    expect(body.length, `${r.method()} ${r.url()}`).toBeLessThan(png.length);
  }

  // /profile/edit rimanda a /profile. Formato non ammesso; rimozione dell'immagine.
  await page.goto("/profile/edit");
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByTestId("avatar-editor").getByLabel("Choose profile image").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("ciao") });
  await expect(page.getByRole("alert").filter({ hasText: "Unsupported format" })).toBeVisible();
  await page.getByTestId("avatar-editor").hover();
  await page.getByRole("button", { name: "Remove image" }).click();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveText("Z");

  // Password: ora in Impostazioni; serve quella attuale.
  await expect(page.getByLabel("Current password", { exact: true })).toHaveCount(0);
  await page.goto("/settings");
  await page.getByLabel("Current password", { exact: true }).fill("sbagliata");
  await page.getByLabel("New password", { exact: true }).fill("password-nuova");
  await page.getByLabel("Repeat the new password", { exact: true }).fill("password-nuova");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The current password is not correct." })).toBeVisible();
  await page.getByLabel("Current password", { exact: true }).fill("password-e2e");
  await page.getByLabel("New password", { exact: true }).fill("password-nuova");
  await page.getByLabel("Repeat the new password", { exact: true }).fill("password-nuova");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password changed" })).toBeVisible();
  await userMenu(page, "Sign out");
  await signIn(page, "e2e-profile", "password-nuova");
  await expect(page.getByTestId("current-user")).toHaveText("e2e-profile");
});

test("notifiche: campanella con pannello e pagina", async ({ page }) => {
  await signIn(page, "e2e-bell");
  await page.goto("/");
  await page.getByTestId("bell").click();
  const panel = page.getByRole("dialog", { name: "Notifications panel" });
  await expect(panel).toContainText("Notifications");
  await panel.getByRole("link", { name: "See all" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifications", exact: true })).toBeVisible();
});
