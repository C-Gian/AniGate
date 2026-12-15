import { purgeExpiredSessions } from "./account/sessions";
import { kvPurgeExpired } from "./cache";
import { runHealthCheck } from "./health";
import { checkNewEpisodes } from "./notifications";
import { DAY, HOUR, MINUTE } from "./time";

type JobsHolder = { __anistreamJobs?: NodeJS.Timeout[] };

function safely(name: string, task: () => Promise<unknown>): () => void {
  return () => {
    task().catch((error: unknown) => {
      console.error(`[job ${name}] ${error instanceof Error ? error.message : String(error)}`);
    });
  };
}

/**
 * Job in background (SPEC §11), avviati una sola volta da instrumentation.ts:
 * controllo uscite ogni ora, health check ogni 24h. Primo giro dopo 1 minuto.
 */
export function startBackgroundJobs(): void {
  const holder = globalThis as typeof globalThis & JobsHolder;
  if (holder.__anistreamJobs) return;

  const airing = safely("uscite", async () => {
    kvPurgeExpired();
    purgeExpiredSessions();
    await checkNewEpisodes();
  });
  const health = safely("health", () => runHealthCheck());

  const timers = [
    setTimeout(airing, MINUTE),
    setInterval(airing, HOUR),
    setTimeout(health, MINUTE),
    setInterval(health, DAY),
  ];
  for (const t of timers) t.unref();
  holder.__anistreamJobs = timers;
}
