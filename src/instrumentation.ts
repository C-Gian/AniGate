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
}
