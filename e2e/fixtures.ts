import { test as base, expect } from "@playwright/test";

/**
 * Ogni test controlla due vincoli della SPEC:
 * - il browser contatta solo localhost (§2, §9);
 * - la CSP non blocca nulla (§9.1).
 */
export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ page }, use) => {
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
      await use();
      expect(external, "richieste verso host esterni").toEqual([]);
      expect(cspErrors, "violazioni CSP").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
