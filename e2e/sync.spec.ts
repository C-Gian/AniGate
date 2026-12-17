import type { Browser, Page } from "@playwright/test";
import { expect, register, signIn, test, userMenu, watchPage } from "./fixtures";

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

/** Menu watchlist della pagina scheda/player: task 009, solo nella riga sotto il player. */
async function chooseList(page: Page, list: string) {
  await page.getByTestId("player-list-state").click();
  await page.getByRole("menuitemradio", { name: list }).click();
  await expect(page.getByTestId("player-list-state")).toContainText(list);
}

test("due istanze: associazione, stesso account, stessi dati entro pochi secondi", async ({ browser }) => {
  const a = await open(browser, A);
  const b = await open(browser, B);

  // 1. Account creato sul "fisso".
  await register(a.page, USER, "password-e2e", A);

  // 2. Il fisso mostra il codice, il portatile (senza account) si associa per IP.
  await a.page.goto(`${A}/settings`);
  await a.page.getByRole("button", { name: "Show pairing code" }).click();
  const code = (await a.page.getByTestId("pairing-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  await b.page.goto(`${B}/login`);
  await b.page.getByRole("link", { name: "Pair this device" }).click();
  await b.page.getByLabel("Or the other device's IP").fill("127.0.0.1:3290");
  await b.page.getByLabel("Code shown on the other device").fill(code.toLowerCase());
  await b.page.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(b.page.getByRole("status").filter({ hasText: "Paired with e2e-A" })).toBeVisible();

  // 3. Sul portatile si entra con l'account creato sul fisso.
  await signIn(b.page, USER, "password-e2e", B);
  await expect(b.page.getByTestId("current-user")).toHaveText(USER);

  // 4. Watchlist: modifica su A → compare su B (la pagina di B si aggiorna da sola).
  await b.page.goto(`${B}/watchlist`);
  await expect(b.page.getByTestId("watchlist-row")).toHaveCount(0);
  await a.page.goto(`${A}/search?q=Frieren`);
  await a.page.getByTestId("media-card").first().click();
  await chooseList(a.page, "Watching");
  await expect(b.page.getByTestId("watchlist-row")).toHaveCount(1, FEW_SECONDS);
  await expect(b.page.getByTestId("watchlist-row")).toContainText(/Frieren/i);
  await expect(b.page.getByTestId("watchlist-row")).toContainText("Watching");

  // 5. Modifica su B → compare su A; l'ultima modifica vince su entrambi.
  await b.page.getByTestId("watchlist-row").getByRole("link").first().click();
  await chooseList(b.page, "Dropped");
  await a.page.goto(`${A}/watchlist`);
  await expect(a.page.getByTestId("watchlist-row")).toContainText("Dropped", FEW_SECONDS);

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
  // Pausa subito (salva la posizione): lo stream mock dura 20 s e a fine episodio Auto next passerebbe al 2.
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await expect(b.page.getByTestId("player-box")).toHaveAttribute("data-saved-position", /^[1-9]\d*$/, { timeout: 15_000 });
  await expect(a.page.getByTestId("continue-item").first()).toContainText("Ep. 1", FEW_SECONDS);
  await a.page.getByTestId("continue-item").first().click();
  await expect(a.page.getByTestId("player-box")).toHaveAttribute("data-resume-from", /^[1-9]\d*$/);

  // 6b. Task 009: la X di "Continue watching" è un dato utente sincronizzato.
  await a.page.goto(`${A}/`);
  const item = a.page.getByTestId("continue-item").first();
  await item.hover();
  await item.getByTestId("continue-remove").click();
  await expect(a.page.getByTestId("continue-item")).toHaveCount(0);
  await expect
    .poll(async () => {
      await b.page.goto(`${B}/`);
      // La sezione arriva in streaming: si conta solo quando c'è (righe o stato vuoto).
      await b.page.getByTestId("continue-item").or(b.page.getByText("You haven't started any episode yet.")).first().waitFor();
      return b.page.getByTestId("continue-item").count();
    }, FEW_SECONDS)
    .toBe(0);

  // 7. Preferenze dell'account sincronizzate.
  await a.page.goto(`${A}/settings`);
  await a.page.getByLabel("Preferred quality").selectOption("480");
  await a.page.getByRole("button", { name: "Save preferences" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: "Preferences saved." })).toBeVisible();
  await expect
    .poll(async () => {
      await b.page.goto(`${B}/settings`);
      return b.page.getByLabel("Preferred quality").inputValue();
    }, FEW_SECONDS)
    .toBe("480");

  // 8. Impostazioni: dispositivo associato con ultimo sync; "Sincronizza ora".
  await expect(b.page.getByTestId("peer-row")).toContainText("e2e-A");
  await expect(b.page.getByTestId("peer-last-sync")).not.toHaveText("never");
  await b.page.getByRole("button", { name: "Sync now" }).click();
  await expect(b.page.getByTestId("peer-row")).toContainText("OK");
  await a.page.goto(`${A}/settings`);
  await expect(a.page.getByTestId("peer-row")).toContainText("e2e-B");

  // 9. Profilo (task 006; task 009: nick in linea nel profilo, password in Impostazioni):
  // nick e nuova password valgono anche sull'altro dispositivo.
  await a.page.goto(`${A}/profile`);
  await a.page.getByRole("button", { name: "Edit nickname" }).click();
  await a.page.getByLabel("Display name", { exact: true }).fill("Utente Sync");
  await a.page.getByRole("button", { name: "Save name" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: "Name updated." })).toBeVisible();
  await a.page.goto(`${A}/settings`);
  await a.page.getByLabel("Current password", { exact: true }).fill("password-e2e");
  await a.page.getByLabel("New password", { exact: true }).fill("password-nuova");
  await a.page.getByLabel("Repeat the new password", { exact: true }).fill("password-nuova");
  await a.page.getByRole("button", { name: "Change password" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: "Password changed" })).toBeVisible();
  await expect
    .poll(async () => {
      await b.page.goto(`${B}/profile`);
      return b.page.getByTestId("profile-name").textContent();
    }, FEW_SECONDS)
    .toBe("Utente Sync");
  await userMenu(b.page, "Sign out");
  await b.page.getByLabel("Username").fill(USER);
  await b.page.getByLabel("Password", { exact: true }).fill("password-e2e");
  await b.page.getByRole("button", { name: "Sign in" }).click();
  await expect(b.page.getByText("Wrong username or password.")).toBeVisible();
  // Dopo un tentativo fallito il form si svuota (reset dei form action di React 19).
  await b.page.getByLabel("Username").fill(USER);
  await b.page.getByLabel("Password", { exact: true }).fill("password-nuova");
  await b.page.getByRole("button", { name: "Sign in" }).click();
  await expect(b.page.getByTestId("current-user")).toHaveText(USER);

  a.check();
  b.check();
  await a.close();
  await b.close();
});
