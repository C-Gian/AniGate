import type { MessageKey, Vars } from "@/i18n";
import { getI18n } from "@/i18n/server";

/**
 * Messaggi delle server action nella lingua dell'utente (task 009). I testi
 * che arrivano dai moduli account e sync (validazioni Zod, AccountError,
 * BackupError, indirizzi) restano com'erano lì (il task non tocca account e
 * sync) e qui diventano chiavi del dizionario; un testo sconosciuto (es.
 * l'errore di un altro dispositivo) passa così com'è.
 */
const SERVER_MESSAGES: Record<string, MessageKey> = {
  "Il nome utente deve avere almeno 3 caratteri.": "account.usernameMin",
  "Il nome utente può avere al massimo 32 caratteri.": "account.usernameMax",
  "Nel nome utente usa solo lettere, numeri, punto, trattino e trattino basso.": "account.usernameChars",
  "La password deve avere almeno 8 caratteri.": "account.passwordMin",
  "La password è troppo lunga.": "account.passwordMax",
  "Nome utente già in uso.": "account.usernameTaken",
  "Account inesistente.": "account.missing",
  "La password attuale non è corretta.": "account.wrongPassword",
  "Il nome visualizzato non può essere vuoto.": "profile.nameEmpty",
  "Il nome visualizzato può avere al massimo 40 caratteri.": "profile.nameMax",
  "Il file non è JSON.": "backup.notJson",
  "Il file non è un backup di AniStream valido.": "backup.invalid",
  "Il codice è di 8 caratteri (es. ABCD-EF23).": "pair.codeLength",
  "Scrivi un indirizzo IP (es. 192.168.1.20 o 192.168.1.20:3210).": "pair.needIp",
  "Sono ammessi solo indirizzi della rete privata (es. 192.168.x.x, 10.x.x.x).": "pair.privateOnly",
  "Porta non valida.": "pair.badPort",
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
