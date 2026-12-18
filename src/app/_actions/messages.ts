import type { MessageKey, Vars } from "@/i18n";
import { getI18n } from "@/i18n/server";

/**
 * Messaggi delle server action nella lingua dell'utente (task 009). I testi
 * di validazione che arrivano dal modulo del profilo restano com'erano lì e
 * qui diventano chiavi del dizionario; un testo sconosciuto passa così com'è.
 */
const SERVER_MESSAGES: Record<string, MessageKey> = {
  "Il nome visualizzato non può essere vuoto.": "profile.nameEmpty",
  "Il nome visualizzato può avere al massimo 40 caratteri.": "profile.nameMax",
};

/** Testo di un errore arrivato dal server, tradotto se è uno di quelli noti. */
export async function serverText(message: string): Promise<string> {
  const { t } = await getI18n();
  const key = SERVER_MESSAGES[message];
  return key ? t(key) : message;
}

/** Più messaggi (es. problemi di una validazione Zod) in una riga. */
export async function serverTexts(messages: string[]): Promise<string> {
  return (await Promise.all(messages.map(serverText))).join(" ");
}

export async function text(key: MessageKey, vars?: Vars): Promise<string> {
  return (await getI18n()).t(key, vars);
}
