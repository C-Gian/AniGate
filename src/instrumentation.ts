type BootFlag = { __anigateBooted?: boolean };

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const g = globalThis as typeof globalThis & BootFlag;
  if (g.__anigateBooted) return;
  g.__anigateBooted = true;

  const { runMigrations } = await import("./server/db/migrate");
  runMigrations();

  const { startBackgroundJobs } = await import("./server/jobs");
  startBackgroundJobs();

  // Warm-up della cache (task 008): non durante `next build`. Task 013: niente più sync in LAN.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    const { startWarmup } = await import("./server/warmup");
    startWarmup();
  }
}
