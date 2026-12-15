import os from "node:os";
import path from "node:path";

// Ogni worker di Vitest usa un DB temporaneo suo: i test non toccano data/anistream.db.
process.env.DATABASE_PATH ??= path.join(
  os.tmpdir(),
  `anistream-test-${process.pid}-${process.env.VITEST_POOL_ID ?? "0"}.db`,
);

const { runMigrations } = await import("@/server/db/migrate");
runMigrations();
