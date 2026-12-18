import { TOTALLY } from "@/config/totally";
import { purgeExpiredSessions } from "./account/sessions";
import { kvPurgeExpired } from "./cache";
import { runHealthCheck } from "./health";
import { DAY, HOUR, MINUTE } from "./time";
import { processOutbox } from "./totally/outbox";

type JobsHolder = { __anigateJobs?: NodeJS.Timeout[] };

function safely(name: string, task: () => Promise<unknown>): () => void {
  return () => {
    task().catch((error: unknown) => {
      console.error(`[job ${name}] ${error instanceof Error ? error.message : String(error)}`);
    });
  };
}

/**
 * Job in background (SPEC §11), avviati una sola volta da instrumentation.ts:
 * pulizia di cache e sessioni scadute ogni ora, health check ogni 24h (primo
 * giro dopo 1 minuto). Task 013: niente più controllo uscite (le notifiche
 * arrivano da To:Tally); coda di uscita verso To:Tally ogni 10 s.
 */
export function startBackgroundJobs(): void {
  const holder = globalThis as typeof globalThis & JobsHolder;
  if (holder.__anigateJobs) return;

  const cleanup = safely("pulizia", async () => {
    kvPurgeExpired();
    purgeExpiredSessions();
  });
  const health = safely("health", () => runHealthCheck());
  const outbox = safely("coda To:Tally", () => processOutbox());

  const timers = [
    setTimeout(cleanup, MINUTE),
    setInterval(cleanup, HOUR),
    setTimeout(health, MINUTE),
    setInterval(health, DAY),
    setInterval(outbox, TOTALLY.outboxTickMs),
  ];
  for (const t of timers) t.unref();
  holder.__anigateJobs = timers;
}
