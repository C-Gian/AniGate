// Migrazione task 010 (rename AniStream → AniGate) del file .env: le chiavi
// col vecchio prefisso prendono quello nuovo; se la chiave nuova c'è già, la
// vecchia resta solo come commento. Valori e resto del file invariati.
// Usata da scripts/bootstrap.mjs; testata in tests/rename-010.test.ts.
export const LEGACY_ENV_PREFIX = "ANISTREAM_";

/** Testo del .env con le chiavi aggiornate (uguale all'ingresso se non c'è nulla da fare). */
export function migrateLegacyEnvText(text) {
  const has = (key) => new RegExp(`^${key}=`, "m").test(text);
  return text.replace(new RegExp(`^${LEGACY_ENV_PREFIX}(\\w+)=`, "gm"), (line, name) =>
    has(`ANIGATE_${name}`) ? `# ${line}` : `ANIGATE_${name}=`,
  );
}
