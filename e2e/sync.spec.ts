import type { Browser, Page } from "@playwright/test";
import { expect, register, signIn, test, watchPage } from "./fixtures";

/**
 * Task 003, criterio di accettazione: due istanze (A = "PC fisso" su 3100,
 * B = "portatile" su 3101) con due DB; stesso account; watchlist, "continua a
 * guardare" e preferenze uguali entro pochi secondi da una modifica. Il
 * browser parla solo con localhost; solo i servizi di sync (3290, 3291)
 * parlano tra loro.
 */
const A = "http://localhost:3100";
const B = "http://localhost:3101";
const USER = "sync-user";
const FEW_SECONDS = { timeout: 10_000 };

async function open(browser: Browser, baseURL: string): Promise<{ page: Page; check: () => void; close: () => Promise<void> }> {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  return { page, check: watchPage(page), close: () => ctx.close() };
}

test.describe.configure({ mode: "serial" });

test("due istanze: associazione, stesso account, stessi dati entro pochi secondi", async ({ browser }) => {
  const a = await open(browser, A);
  const b = await open(browser, B);

  // 1. Account creato sul "fisso".
  await register(a.page, USER, "password-e2e", A);

  // 2. Il fisso mostra il codice, il portatile (senza account) si associa per IP.
  await a.page.goto(`${A}/settings`);
  await a.page.getByRole("button", { name: "Mostra codice di associazione" }).click();
  const code = (await a.page.getByTestId("pairing-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  await b.page.goto(`${B}/login`);
  await b.page.getByRole("link", { name: "Associa questo dispositivo" }).click();
  await b.page.getByLabel("Oppure IP dell'altro dispositivo").fill("127.0.0.1:3290");
  await b.page.getByLabel("Codice mostrato sull'altro dispositivo").fill(code.toLowerCase());
  await b.page.getByRole("button", { name: "Associa" }).click();
  await expect(b.page.getByRole("status")).toContainText("Associato a e2e-A");

  // 3. Sul portatile si entra con l'account creato sul fisso.
  await signIn(b.page, USER, "password-e2e", B);
  await expect(b.page.getByTestId("current-user")).toHaveText(USER);

  // 4. Watchlist: modifica su A → compare su B (la pagina di B si aggiorna da sola).
  await b.page.goto(`${B}/watchlist`);
  await expect(b.page.getByTestId("watchlist-row")).toHaveCount(0);
  await a.page.goto(`${A}/search?q=Frieren`);
  await a.page.getByTestId("media-card").first().click();
  await a.page.getByRole("combobox", { name: "Watchlist" }).selectOption("watching");
  await a.page.getByRole("button", { name: "Aggiungi alla watchlist" }).click();
  await expect(a.page.getByText("Ora: In visione")).toBeVisible();
  await expect(b.page.getByTestId("watchlist-row")).toHaveCount(1, FEW_SECONDS);
  await expect(b.page.getByTestId("watchlist-row")).toContainText(/Frieren/i);
  await expect(b.page.getByTestId("watchlist-row")).toContainText("In visione");

  // 5. Modifica su B → compare su A; l'ultima modifica vince su entrambi.
  await b.page.getByTestId("watchlist-row").getByRole("link").first().click();
  await b.page.getByRole("combobox", { name: "Watchlist" }).selectOption("paused");
  await b.page.getByRole("button", { name: "Aggiorna" }).click();
  await expect(b.page.getByText("Ora: In pausa")).toBeVisible();
  await a.page.goto(`${A}/watchlist`);
  await expect(a.page.getByTestId("watchlist-row")).toContainText("In pausa", FEW_SECONDS);

  // 6. "Continua a guardare": B guarda qualche secondo, A lo ritrova in home.
  await a.page.goto(`${A}/`);
  await b.page.goto(`${B}/watchlist`);
  await b.page.getByTestId("watchlist-row").getByRole("link").first().click();
  await b.page.getByTestId("episode-link").first().click();
  const video = b.page.getByTestId("player");
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(6);
  await expect(b.page.getByTestId("progress-status")).toContainText("Posizione salvata", { timeout: 15_000 });
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await expect(a.page.getByTestId("continue-item").first()).toContainText("Ep. 1", FEW_SECONDS);
  await a.page.getByTestId("continue-item").first().click();
  await expect(a.page.getByTestId("progress-status")).toContainText("Ripresa da");

  // 7. Preferenze dell'account sincronizzate.
  await a.page.goto(`${A}/settings`);
  await a.page.getByLabel("Qualità preferita").selectOption("480");
  await a.page.getByRole("button", { name: "Salva preferenze" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: "Preferenze salvate." })).toBeVisible();
  await expect
    .poll(async () => {
      await b.page.goto(`${B}/settings`);
      return b.page.getByLabel("Qualità preferita").inputValue();
    }, FEW_SECONDS)
    .toBe("480");

  // 8. Impostazioni: dispositivo associato con ultimo sync; "Sincronizza ora".
  await expect(b.page.getByTestId("peer-row")).toContainText("e2e-A");
  await expect(b.page.getByTestId("peer-last-sync")).not.toHaveText("mai");
  await b.page.getByRole("button", { name: "Sincronizza ora" }).click();
  await expect(b.page.getByTestId("peer-row")).toContainText("OK");
  await a.page.goto(`${A}/settings`);
  await expect(a.page.getByTestId("peer-row")).toContainText("e2e-B");

  a.check();
  b.check();
  await a.close();
  await b.close();
});
