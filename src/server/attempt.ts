import { redirect } from "next/navigation";
import { TotallySessionExpired } from "./totally/client";

/** Esito di un caricamento dati: permette alla UI di scegliere lo stato senza try/catch attorno al JSX. */
export type Attempt<T> = { ok: true; value: T } | { ok: false; error: string; cause: unknown };

export async function attempt<T>(load: () => T | Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (cause) {
    // Task 013: sessione To:Tally chiusa (refresh rifiutato) → di nuovo al login.
    if (cause instanceof TotallySessionExpired) redirect("/login");
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause), cause };
  }
}
