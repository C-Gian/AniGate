/**
 * Task 008: la cache del router di Next tiene le pagine visitate per 30 s
 * (`staleTimes.dynamic`). Il player segna qui che ha salvato il progresso;
 * quando si esce dalla pagina /watch, LeavePlayerRefresh ricarica i dati della
 * pagina nuova, così "Continua a guardare" e la cronologia non restano vecchi.
 */
let saved = false;

export function markProgressSaved(): void {
  saved = true;
}

/** Vero se il player ha salvato qualcosa dall'ultima chiamata (e azzera il segno). */
export function takeProgressSaved(): boolean {
  const was = saved;
  saved = false;
  return was;
}
