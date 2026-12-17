/**
 * Migrazione task 010 (rename AniStream → AniGate). Nomi usati dalle versioni
 * precedenti, letti solo per spostare i dati sul nome nuovo e per parlare con
 * i PC non ancora aggiornati. È l'unico posto del codice TypeScript con il
 * vecchio nome; gli script .mjs/.ps1/.sh hanno le loro poche righe uguali.
 * Va bene anche nel browser: sono solo nomi, nessun segreto.
 */
export const LEGACY = {
  /** File SQLite in `data/` (spostato su `anigate.db` al primo avvio). */
  dbFile: "anistream.db",
  /** Database IndexedDB dell'immagine profilo (copiato su `anigate-local`). */
  indexedDb: "anistream-local",
  /** Variabile del provider finto (letta se manca `ANIGATE_MOCK`). */
  mockEnv: "ANISTREAM_MOCK",
  /** Formato dei backup JSON esportati prima del rename (ancora importabili). */
  backupFormat: "anistream-backup",
  /** Protocollo di sync dei PC non aggiornati (accettato insieme al nuovo). */
  sync: {
    app: "anistream",
    serviceType: "anistream-sync",
    pairLabel: "ANISTREAM-PAIR-1",
    keyLabel: "ANISTREAM-SYNC-KEY-1",
    sigLabel: "ANISTREAM-SYNC-1",
    headerPrefix: "x-anistream-",
  },
} as const;
