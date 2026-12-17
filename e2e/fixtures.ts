import { test as base, expect, type Page } from "@playwright/test";

/**
 * Ogni test controlla due vincoli della SPEC:
 * - il browser contatta solo localhost (§2, §9);
 * - la CSP non blocca nulla (§9.1).
 * `watchPage` applica gli stessi controlli a pagine aperte in altri contesti
 * (test di sync con due istanze).
 */
export function watchPage(page: Page): () => void {
  const external: string[] = [];
  const cspErrors: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "localhost") {
      external.push(req.url());
    }
  });
  page.on("console", (msg) => {
    if (/Content[- ]Security[- ]Policy|Refused to (load|execute|apply|connect)/i.test(msg.text())) {
      cspErrors.push(msg.text());
    }
  });
  return () => {
    expect(external, "richieste verso host esterni").toEqual([]);
    expect(cspErrors, "violazioni CSP").toEqual([]);
  };
}

export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ page }, use) => {
      const check = watchPage(page);
      await use();
      check();
    },
    { auto: true },
  ],
});

/** Apre il menu dell'avatar nell'header (task 007) e sceglie una voce (Profile, Watchlist, History, Settings, Sign out…; task 009: interfaccia in inglese di default). */
export async function userMenu(page: Page, item: string): Promise<void> {
  await page.getByTestId("user-menu").click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/**
 * Task 008: in riproduzione i controlli del player spariscono dopo 3 s; come un
 * utente, il test passa col mouse sul video prima di usarli.
 */
export async function showPlayerControls(page: Page): Promise<void> {
  const box = page.getByTestId("player-box");
  await box.hover();
  await expect(box).toHaveAttribute("data-controls", "visible");
}

/** Entra con l'account; se non esiste ancora su questa istanza lo registra. */
export async function signIn(page: Page, username: string, password = "password-e2e", baseURL = ""): Promise<void> {
  await page.goto(`${baseURL}/login`);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const outcome = await Promise.race([
    page.getByTestId("current-user").waitFor().then(() => "ok" as const),
    // Solo il messaggio del form: Next ha anche un role="alert" vuoto (annuncio di rotta).
    page.getByRole("alert").filter({ hasText: "Wrong username or password" }).waitFor().then(() => "error" as const),
  ]);
  if (outcome === "ok") return;
  await register(page, username, password, baseURL);
}

export async function register(page: Page, username: string, password = "password-e2e", baseURL = ""): Promise<void> {
  await page.goto(`${baseURL}/register`);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Repeat the password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByTestId("current-user")).toHaveText(username);
}

export { expect };
