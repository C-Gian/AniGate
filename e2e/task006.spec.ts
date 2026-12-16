import type { Page, Request } from "@playwright/test";
import { expect, showPlayerControls, signIn, test, userMenu } from "./fixtures";

/**
 * Task 006: elementi delle pagine (struttura). Ogni test usa il proprio
 * account, così non dipende dall'ordine; il guard di fixtures.ts controlla
 * comunque che il browser parli solo con localhost e che la CSP non blocchi nulla.
 */

/** One Piece: titolo lungo (oltre 1000 episodi su AniList → mock con lo stesso numero). */
const LONG_ANIME = 21;

/** Parole di elementi "community" che non devono esserci (criterio di accettazione). */
/** In registrazione delle fixture AniList è reale e lento (30 richieste/min). */
const RECORDING = process.env.ANILIST_RECORD === "1";

const COMMUNITY = /\b(Community|Discord|Forum|Commenti|Chat|Amici|Achievement|Condividi)\b/;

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
  await expect(hero.getByRole("link", { name: "Info" })).toHaveAttribute("href", /^\/anime\/\d+$/);
  await expect(hero.getByTestId("add-to-list")).toContainText("Aggiungi alla lista");
  await expect(hero.getByTestId("hero-episode")).toHaveText(/(Inizia|Riprendi) episodio \d+/);
  // Col puntatore sopra lo scorrimento automatico si ferma; frecce e indicatori cambiano slide.
  await hero.hover();
  const before = await hero.getByTestId("hero-title").textContent();
  await hero.getByRole("button", { name: "Successivo" }).click();
  await expect(hero.getByTestId("hero-title")).not.toHaveText(before ?? "");
  const dot = hero.getByRole("button", { name: /^Vai a 2: / });
  const dotTitle = ((await dot.getAttribute("aria-label")) ?? "").replace(/^Vai a 2: /, "");
  await dot.click();
  await expect(hero.getByTestId("hero-title")).toHaveText(dotTitle);
  await expect(dot).toHaveAttribute("aria-current", "true");
  // Il banner passa da next/image: percorso locale (/_next/image, o il segnaposto SVG delle fixture).
  await expect(hero.locator("img").first()).toHaveAttribute("src", /^\/(_next\/image\?|cover-placeholder\.svg)/);

  // 3. Trending now: riga orizzontale con card complete e "Vedi tutti".
  const trending = page.locator('section[aria-labelledby="h-trending"]');
  const card = trending.getByTestId("media-card").first();
  await expect(card).toHaveAttribute("href", /^\/anime\/\d+$/);
  await expect(card.getByTestId("score")).toBeVisible();
  await expect(card.locator("img")).toBeVisible();

  // 4. Discover (3 schede) a sinistra, Top anime 1-10 (3 schede) a destra.
  const discover = page.locator('section[aria-labelledby="h-discover"]');
  for (const tab of ["Season", "Popular", "Top rated"]) await expect(discover.getByRole("tab", { name: tab })).toBeVisible();
  await expect(discover.getByTestId("media-card").first()).toBeVisible();
  await discover.getByRole("tab", { name: "Top rated" }).click();
  await expect(discover.getByTestId("discover-more")).toHaveAttribute("href", "/search?sort=SCORE_DESC");
  const top = page.locator('section[aria-labelledby="h-top"]');
  for (const tab of ["Oggi", "Settimana", "Sempre"]) await expect(top.getByRole("tab", { name: tab })).toBeVisible();
  await top.getByRole("tab", { name: "Sempre" }).click();
  await expect(top.getByRole("tabpanel").getByTestId("top-item")).toHaveCount(10);
  await top.getByRole("tab", { name: "Settimana" }).click();
  await expect(top.getByRole("tabpanel").getByTestId("top-item").first()).toBeVisible();
  const discoverBox = await discover.boundingBox();
  const topBox = await top.boundingBox();
  expect(topBox && discoverBox && topBox.x > discoverBox.x).toBe(true);

  // 5. Schedule: 7 giorni da oggi, ora locale, "Uscito" o countdown.
  const schedule = page.locator('section[aria-labelledby="h-schedule"]');
  await expect(schedule.getByRole("tab")).toHaveCount(7);
  await expect(schedule.getByRole("tab").first()).toContainText("Oggi");
  let found = false;
  for (let i = 0; i < 7 && !found; i++) {
    await schedule.getByRole("tab").nth(i).click();
    found = (await schedule.getByRole("tabpanel").getByTestId("schedule-item").count()) > 0;
  }
  if (found) {
    const item = schedule.getByRole("tabpanel").getByTestId("schedule-item").first();
    await expect(item.locator("time")).toHaveText(/^\d{2}:\d{2}$/);
    await expect(item).toContainText(/Episodio \d+/);
    await expect(item.getByTestId("schedule-status")).toHaveText(/^(Uscito|tra (\d+g ?)?(\d+h ?)?(\d+m)?)$/);
  } else {
    // Le fixture AniList sono una foto del giorno in cui sono state registrate: passata
    // una settimana le uscite non cadono più nei 7 giorni da oggi (pnpm fixtures:record le rinnova).
    await expect(schedule.getByRole("tabpanel")).toContainText("Nessuna uscita in questo giorno.");
    test.info().annotations.push({ type: "fixture", description: "schedule: fixture più vecchie di 7 giorni, giorni vuoti" });
  }

  // 6. Coming soon con badge "Presto".
  const coming = page.locator('section[aria-labelledby="h-coming"]');
  await expect(coming.getByTestId("card-badge").first()).toHaveText("Presto");

  // 7. Footer.
  const footer = page.getByRole("navigation", { name: "Footer" });
  for (const l of ["Questa stagione", "In arrivo", "Film", "Serie TV", "Schedule"]) await expect(footer.getByRole("link", { name: l })).toBeVisible();

  // Ordine dall'alto in basso.
  const ys = [
    await topOf(page, '[data-testid="hero"]'),
    await topOf(page, 'section[aria-labelledby="h-continue"]'),
    await topOf(page, 'section[aria-labelledby="h-trending"]'),
    await topOf(page, 'section[aria-labelledby="h-discover"]'),
    await topOf(page, 'section[aria-labelledby="h-schedule"]'),
    await topOf(page, 'section[aria-labelledby="h-coming"]'),
    await topOf(page, 'nav[aria-label="Footer"]'),
  ];
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);

  // Nessun elemento community.
  expect(await page.locator("body").innerText()).not.toMatch(COMMUNITY);

  // "Vedi tutti" apre la ricerca con i filtri impostati.
  await trending.getByRole("link", { name: "Vedi tutti →" }).click();
  await expect(page).toHaveURL(/\/search\?sort=TRENDING_DESC$/);
  await expect(page.getByLabel("Ordinamento")).toHaveValue("TRENDING_DESC");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Footer → Film.
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Film" }).click();
  await expect(page).toHaveURL(/format=MOVIE/);
  await expect(page.getByLabel("Formato")).toHaveValue("MOVIE");
});

test("ricerca: '/', filtri, risultati e paginazione vera nell'URL", async ({ page }) => {
  await signIn(page, "e2e-search");
  await page.goto("/");

  // "/" mette a fuoco la ricerca globale dell'header.
  await page.locator("body").press("/");
  const global = page.getByRole("combobox", { name: "Cerca anime" });
  await expect(global).toBeFocused();
  await global.fill("Frieren");
  await global.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Frieren$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText('Risultati per "Frieren"');
  await expect(page.getByTestId("results-count")).toHaveText(/\d+ titol/);

  // Filtri presenti.
  for (const l of ["Testo", "Formato", "Anno", "Stagione", "Stato", "Tag", "Studio", "Ordinamento"]) await expect(page.getByLabel(l, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pulisci" })).toHaveAttribute("href", "/search");

  // Paginazione: ordinamento per popolarità, 24 per pagina.
  await page.goto("/search?sort=POPULARITY_DESC");
  await expect(page.getByTestId("media-card")).toHaveCount(24);
  await expect(page.getByTestId("results-count")).toHaveText(/^oltre \d+ titoli$/);
  const pages = page.getByRole("navigation", { name: "Pagine" });
  await expect(pages.getByRole("link", { name: "Pagina 1" })).toHaveAttribute("aria-current", "page");
  const firstTitle = await page.getByTestId("media-card").first().textContent();
  await pages.getByRole("link", { name: "Pagina 2" }).click();
  await expect(page).toHaveURL(/sort=POPULARITY_DESC&page=2$/);
  await expect(pages.getByRole("link", { name: "Pagina 2" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("media-card")).toHaveCount(24);
  await expect(page.getByTestId("media-card").first()).not.toHaveText(firstTitle ?? "");
  await pages.getByRole("link", { name: "Successiva →" }).click();
  await expect(page).toHaveURL(/page=3$/);
  await pages.getByRole("link", { name: "← Precedente" }).click();
  await expect(page).toHaveURL(/page=2$/);
  // Lo stato è nell'URL: ricaricando si resta lì.
  await page.reload();
  await expect(pages.getByRole("link", { name: "Pagina 2" })).toHaveAttribute("aria-current", "page");

  // Generi come chip multipli.
  await page.goto("/search");
  const genres = page.getByRole("group", { name: "Generi" });
  await genres.getByText("Action", { exact: true }).click();
  await genres.getByText("Comedy", { exact: true }).click();
  await page.getByRole("button", { name: "Cerca", exact: true }).click();
  await expect(page).toHaveURL(/genre=Action&genre=Comedy/);
  await expect(page.getByRole("checkbox", { name: "Action" })).toBeChecked();
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Studio: modalità esclusiva con avviso.
  await page.goto("/search?studio=Madhouse");
  await expect(page.getByRole("note")).toContainText("Anime dello studio");
  await expect(page.getByTestId("media-card").first()).toBeVisible();

  // Lettera A-Z/#: catalogo locale, con avviso.
  await page.goto("/search");
  await page.getByRole("navigation", { name: "Iniziale del titolo" }).getByRole("link", { name: "F", exact: true }).click();
  await expect(page).toHaveURL(/letter=F/);
  await expect(page.getByRole("note")).toContainText("catalogo locale");
  await expect(page.getByTestId("results-count")).toHaveText(/^\d+ titol/);
});

test("scheda/player con molti episodi: 3 colonne, griglia a blocchi, correlati", async ({ page }) => {
  test.setTimeout(RECORDING ? 900_000 : 180_000);
  await signIn(page, "e2e-long");
  await page.goto(`/anime/${LONG_ANIME}`);
  await expect(page).toHaveURL(new RegExp(`/watch/${LONG_ANIME}/1$`));

  // Breadcrumb e scheda.
  const crumbs = page.getByRole("navigation", { name: "Percorso" });
  await expect(crumbs).toContainText("Home");
  await expect(crumbs).toContainText("Episodio 1");
  const info = page.getByRole("complementary", { name: "Scheda" });
  await expect(info.getByRole("heading", { level: 1 })).toContainText("ONE PIECE", { ignoreCase: true });
  await expect(info.getByTestId("format-badge")).toHaveText("TV");
  await expect(info.getByTestId("status-badge")).not.toBeEmpty();
  await expect(info.getByTestId("current-episode")).toHaveText("Stai guardando: episodio 1");
  for (const k of ["Uscita", "Episodi", "Punteggio", "Preferiti", "Studio"]) await expect(info.getByText(k, { exact: true })).toBeVisible();
  await expect(info.getByRole("list", { name: "Generi" }).getByRole("listitem").first()).toBeVisible();
  await expect(info.getByTestId("add-to-list")).toBeVisible();

  // Player con controlli, toggle, sorgenti (task 008: niente "salta 85 s" né screenshot, sorgenti dentro il player).
  await expect(page.getByTestId("player")).toBeVisible();
  await showPlayerControls(page);
  await expect(page.getByTestId("play-toggle")).toHaveAttribute("aria-label", /^(Play|Pausa) \(k\)$/);
  for (const name of ["Indietro 10 secondi (←)", "Avanti 10 secondi (→)", "Impostazioni", "Picture-in-picture (p)", "Schermo intero (f)"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  for (const name of [/Salta 85/, /Screenshot/]) await expect(page.getByRole("button", { name })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Volume" })).toBeVisible();
  await expect(page.getByTestId("player-time")).toBeVisible();
  for (const t of ["Auto play", "Auto next", "Auto skip"]) await expect(page.getByRole("switch", { name: t })).toBeVisible();
  await expect(page.getByTestId("player-box").getByTestId("source-selector")).toContainText("Episodio non funziona? Prova un'altra sorgente.");
  await expect(page.getByTestId("source-selector").getByRole("link", { name: "Sorgente 1" })).toHaveAttribute("aria-current", "true");

  // Episodi: oltre 100 episodi → griglia a blocchi, selettore, ricerca per numero, toggle.
  const panel = page.getByTestId("episode-panel");
  await expect(panel).toHaveAttribute("data-view", "grid");
  const total = Number((await panel.getByRole("heading").textContent())?.match(/\((\d+)\)/)?.[1]);
  expect(total).toBeGreaterThan(1000);
  await expect(panel.getByTestId("episode-link")).toHaveCount(100);
  await expect(panel.getByTestId("episode-link").first()).toHaveAttribute("aria-current", "page");
  await panel.getByLabel("Blocco episodi").selectOption({ label: "101-200" });
  await expect(panel.getByTestId("episode-link").first()).toHaveText("101");
  await panel.getByRole("button", { name: "Vista lista" }).click();
  await expect(panel).toHaveAttribute("data-view", "list");
  await expect(panel.getByTestId("episode-link").first()).toContainText("101");
  await panel.getByRole("button", { name: "Vista griglia" }).click();
  await panel.getByLabel("Cerca episodio per numero").fill("1050");
  await panel.getByRole("button", { name: "Vai" }).click();
  await expect(page).toHaveURL(new RegExp(`/watch/${LONG_ANIME}/1050$`));
  await expect(crumbs).toContainText("Episodio 1050");
  await expect(page.getByTestId("episode-panel").getByRole("link", { name: "1050", exact: true })).toHaveAttribute("aria-current", "page");

  // Layout del task 007: player ed episodi affiancati, scheda a tutta larghezza sotto il player.
  const player = await page.getByTestId("player").boundingBox();
  const episodes = await page.getByTestId("episode-panel").boundingBox();
  const card = await info.boundingBox();
  expect(player && episodes && card && player.x < episodes.x && card.y >= player.y + player.height).toBe(true);

  // Sotto: "Stagioni e correlati" con il titolo attuale evidenziato, poi i consigliati.
  const franchise = page.getByTestId("franchise");
  await expect(franchise).toBeVisible({ timeout: RECORDING ? 600_000 : 120_000 });
  await expect(franchise.getByTestId("media-card").nth(1)).toBeVisible();
  await expect(franchise.locator('[aria-current="true"]')).toHaveCount(1);
  const recs = await topOf(page, 'section[aria-labelledby="w-recs"]');
  expect(recs).toBeGreaterThan(await topOf(page, 'section[aria-labelledby="w-franchise"]'));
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

test("profilo: intestazione, contatori, liste, activity, modifica; l'immagine resta nel browser", async ({ page }) => {
  await signIn(page, "e2e-profile");

  // Un titolo in Planned e un episodio visto oltre l'80%.
  await page.goto("/search?q=Frieren");
  await page.getByTestId("media-card").first().click();
  await expect(page).toHaveURL(/\/watch\/\d+\/1$/);
  await page.getByTestId("add-to-list").first().click();
  await page.getByRole("menuitemradio", { name: "Planned" }).click();
  await expect(page.getByTestId("add-to-list").first()).toContainText("Planned");
  const video = page.getByTestId("player");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration || 0), { timeout: 20_000 }).toBeGreaterThan(0);
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    v.currentTime = v.duration * 0.9;
    await v.play().catch(() => undefined);
    v.pause();
  });
  await expect(page.getByTestId("player-box")).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });

  await userMenu(page, "Profilo");
  await expect(page.getByTestId("profile-name")).toHaveText("e2e-profile");
  await expect(page.getByText(/^Iscritto il /)).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifica profilo" })).toBeVisible();
  await expect(page.getByTestId("avatar").first()).toHaveText("E");
  await expect(page.getByTestId("count-planning")).toHaveText("1");
  await expect(page.getByTestId("count-watching")).toHaveText("0");
  await expect(page.getByTestId("count-episodes")).toHaveText("1");
  await expect(page.getByRole("list", { name: "Legenda" })).toContainText("Planned 1");

  // Liste a schede con tabella, ricerca, ordinamento e opzione notifiche della lista.
  for (const l of ["Watching", "Completed", "Dropped", "Planned"]) await expect(page.getByRole("tab", { name: new RegExp(`^${l} \\(`) })).toBeVisible();
  await page.getByRole("tab", { name: /^Planned/ }).click();
  const tabPanel = page.getByRole("tabpanel");
  await expect(tabPanel.getByTestId("watchlist-row")).toHaveCount(1);
  for (const h of ["#", "Copertina", "Titolo", "Punteggio AniList", "Tipo", "Episodi", "Anno"]) await expect(tabPanel.getByRole("columnheader", { name: h, exact: true })).toBeVisible();
  const notify = tabPanel.getByRole("switch", { name: /Ricevi notifiche per gli elementi di questa lista/ });
  await expect(notify).toBeChecked();
  await notify.click();
  await expect(notify).not.toBeChecked();
  await page.getByLabel("Cerca nella lista").fill("zzzz");
  await expect(tabPanel.getByTestId("watchlist-row")).toHaveCount(0);
  await page.getByLabel("Cerca nella lista").fill("");
  await page.getByLabel("Ordina per").selectOption("score");
  await page.getByRole("button", { name: /Ordine decrescente/ }).click();
  await expect(page.getByRole("button", { name: /Ordine crescente/ })).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: /^Planned/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Ricevi notifiche/ })).not.toBeChecked();
  await page.getByRole("tab", { name: /^Completed/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Ricevi notifiche/ })).not.toBeChecked();
  await page.getByRole("tab", { name: /^Watching/ }).click();
  await expect(page.getByRole("tabpanel").getByRole("switch", { name: /Ricevi notifiche/ })).toBeChecked();

  // Activity calendar: 60 settimane × 7 righe, oggi con 1 episodio, tooltip.
  await expect(page.getByTestId("activity-total")).toHaveText("1 episodio nelle ultime 60 settimane");
  const calendar = page.getByTestId("activity-calendar");
  await expect(calendar.getByRole("row")).toHaveCount(60);
  const day = calendar.locator('[data-count="1"]');
  await expect(day).toHaveCount(1);
  await day.hover();
  await expect(page.getByRole("tooltip")).toContainText("1 episodio");

  // Modifica profilo: nick.
  await page.getByRole("link", { name: "Modifica profilo" }).click();
  await page.getByLabel("Nome visualizzato", { exact: true }).fill("Zeta Profilo");
  await page.getByRole("button", { name: "Salva nome" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Nome aggiornato." })).toBeVisible();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveText("Z");

  // Immagine profilo: solo IndexedDB, nessuna richiesta la porta al server.
  const sent: Request[] = [];
  const onRequest = (r: Request) => {
    if (r.method() !== "GET") sent.push(r);
  };
  page.on("request", onRequest);
  const png = await samplePng(page);
  await page.getByLabel("Scegli immagine profilo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("status").filter({ hasText: "Immagine salvata in questo browser." })).toBeVisible();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveAttribute("data-has-image", "true");
  await expect(page.getByRole("banner").getByTestId("avatar").locator("img")).toHaveAttribute("src", /^data:image\/(webp|png);base64,/);
  await page.reload();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveAttribute("data-has-image", "true");
  await page.goto("/profile");
  await expect(page.getByTestId("avatar").first()).toHaveAttribute("data-has-image", "true");
  page.off("request", onRequest);
  for (const r of sent) {
    const body = r.postDataBuffer();
    if (!body) continue;
    const text = body.toString("latin1");
    expect(text, `${r.method()} ${r.url()}`).not.toMatch(/data:image|RIFF|WEBP|\x89PNG|me\.png/);
    expect(body.length, `${r.method()} ${r.url()}`).toBeLessThan(png.length);
  }

  // Formato non ammesso.
  await page.goto("/profile/edit");
  await page.getByLabel("Scegli immagine profilo").setInputFiles({ name: "x.txt", mimeType: "text/plain", buffer: Buffer.from("ciao") });
  await expect(page.getByRole("alert").filter({ hasText: "Formato non supportato" })).toBeVisible();
  await page.getByRole("button", { name: "Rimuovi immagine" }).click();
  await expect(page.getByRole("banner").getByTestId("avatar")).toHaveText("Z");

  // Password: serve quella attuale.
  await page.getByLabel("Password attuale", { exact: true }).fill("sbagliata");
  await page.getByLabel("Nuova password", { exact: true }).fill("password-nuova");
  await page.getByLabel("Ripeti la nuova password", { exact: true }).fill("password-nuova");
  await page.getByRole("button", { name: "Cambia password" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "La password attuale non è corretta." })).toBeVisible();
  await page.getByLabel("Password attuale", { exact: true }).fill("password-e2e");
  await page.getByLabel("Nuova password", { exact: true }).fill("password-nuova");
  await page.getByLabel("Ripeti la nuova password", { exact: true }).fill("password-nuova");
  await page.getByRole("button", { name: "Cambia password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Password cambiata" })).toBeVisible();
  await userMenu(page, "Esci");
  await signIn(page, "e2e-profile", "password-nuova");
  await expect(page.getByTestId("current-user")).toHaveText("e2e-profile");
});

test("notifiche: campanella con pannello e pagina", async ({ page }) => {
  await signIn(page, "e2e-bell");
  await page.goto("/");
  await page.getByTestId("bell").click();
  const panel = page.getByRole("dialog", { name: "Pannello notifiche" });
  await expect(panel).toContainText("Notifiche");
  await panel.getByRole("link", { name: "Vedi tutte" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "Notifiche" })).toBeVisible();
});
