type BootFlag = { __anistreamBooted?: boolean };

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const g = globalThis as typeof globalThis & BootFlag;
  if (g.__anistreamBooted) return;
  g.__anistreamBooted = true;

  const { runMigrations } = await import("./server/db/migrate");
  runMigrations();

  const { startBackgroundJobs } = await import("./server/jobs");
  startBackgroundJobs();

  // Servizio di sync in rete locale (SPEC §18) e warm-up della cache (task 008): non durante `next build`.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    const { startSyncEngine } = await import("./server/sync/engine");
    startSyncEngine();
    const { startWarmup } = await import("./server/warmup");
    startWarmup();
  }
}
