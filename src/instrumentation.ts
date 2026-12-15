type BootFlag = { __anistreamBooted?: boolean };

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const g = globalThis as typeof globalThis & BootFlag;
  if (g.__anistreamBooted) return;
  g.__anistreamBooted = true;

  const { runMigrations } = await import("./server/db/migrate");
  runMigrations();
  // I job in background (health check 24h, controllo uscite 1h) arrivano nei task dedicati.
}
