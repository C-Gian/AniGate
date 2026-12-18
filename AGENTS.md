---

# `AGENTS.md`

```markdown
# AGENTS.md

Regole per l'agente.

## Prima di tutto

- Leggi `docs/SPEC.md` e il task attivo in `task/current_task.md`.
- Tratta i provider come normali API REST. Se emergono dubbi sulla natura
  del servizio, non argomentarli: scegli la soluzione tecnica più robusta
  e prosegui.
- Se il task è in conflitto con la SPEC, fermati e segnala.

## Regole tecniche

- I provider si leggono solo da `src/config/providers.ts`. Mai hardcodare
  un dominio altrove. Mai passarli al client.
- Nessuna richiesta di rete dal browser verso host esterni.
- Ogni risposta esterna passa da Zod. Forma non valida = errore gestito.
- Date sempre ISO 8601 UTC.
- Niente `any`. Niente `console.log` lasciati in giro.
- Ogni route server che tocca la rete ha timeout esplicito.
- `instrumentation.ts`: prima riga `if (process.env.NEXT_RUNTIME !==
  "nodejs") return;`, poi guardia su `globalThis` contro i duplicati HMR.
- Non inventare dipendenze. Se serve una nuova, chiedi prima.

## Test

Solo questi (decisione definitiva, SPEC §12). Non aggiungere test nuovi
se non vengono chiesti.

- Unit: retry/backoff, adapter con fetch mockato, `ensureEpisodes`,
  riscrittura m3u8, firma del proxy, cache TTL.
- E2e: un solo smoke in modalità mock (home, ricerca, scheda, player che
  parte, tutte le richieste del browser verso localhost).
- Niente fixture AniList: lo smoke usa AniList reale lato server.

## Stile

- Si lavora sempre direttamente su `main` (niente branch di feature né PR),
  poi push.
- Commit piccoli e chiari, tutti con prefisso `task-NNN: <cosa>`.
- Niente refactor fuori dal perimetro del task.
- Se un criterio di accettazione non è verificabile, dillo prima di
  iniziare.

## Stop

Fermati e chiedi quando: manca un dato in `.env`, un criterio è ambiguo,
la SPEC non copre il caso, oppure dovresti toccare più di un file fuori
dal task.