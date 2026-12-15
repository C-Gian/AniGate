import { getEnv } from "./env";
import { fetchWithRetry } from "./http";

export const NTFY_TIMEOUT_MS = 5_000;

/** Gli header HTTP accettano solo ASCII stampabile. */
const asciiHeader = (v: string) => v.replace(/[^ -~]/g, "").trim() || "AniStream";

/**
 * Invio a ntfy (SPEC §11): opzionale (NTFY_URL), fire-and-forget, timeout 5s,
 * nessun retry, errori solo loggati. Non blocca mai il chiamante.
 */
export function notifyNtfy(title: string, message: string): void {
  let url: string | undefined;
  try {
    url = getEnv().NTFY_URL;
  } catch {
    return;
  }
  if (!url) return;
  void fetchWithRetry(
    url,
    { method: "POST", body: message, headers: { Title: asciiHeader(title) } },
    { timeoutMs: NTFY_TIMEOUT_MS, retries: 0 },
  )
    .then((res) => {
      if (!res.ok) console.error(`[ntfy] HTTP ${res.status}`);
      return res.body?.cancel();
    })
    .catch((error: unknown) => {
      console.error(`[ntfy] invio fallito: ${error instanceof Error ? error.message : String(error)}`);
    });
}
