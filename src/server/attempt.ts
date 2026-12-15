/** Esito di un caricamento dati: permette alla UI di scegliere lo stato senza try/catch attorno al JSX. */
export type Attempt<T> = { ok: true; value: T } | { ok: false; error: string; cause: unknown };

export async function attempt<T>(load: () => T | Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause), cause };
  }
}
