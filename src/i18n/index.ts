import type { en } from "./en";
import { createFormatters, type Formatters } from "./format";

/**
 * Lingua dell'interfaccia (task 009): inglese di default, italiano a scelta
 * (preferenza `language` dell'account, sincronizzata). Un dizionario per
 * lingua (`en.ts`, `it.ts`) e un `t()` che vale sia lato server sia lato
 * client: nessuna dipendenza, solo dati e Intl. I dati di AniList (titoli,
 * sinossi, generi) non passano di qui.
 *
 * Questo modulo è puro (nessun dizionario importato): il server sceglie il
 * dizionario (`dictionaries.ts`, `server.ts`), il client riceve solo quello
 * della lingua attiva dal layout (`I18nProvider`).
 */

export const LOCALES = ["en", "it"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export type MessageKey = keyof typeof en;
/** Ogni dizionario ha tutte le chiavi dell'inglese (controllato da TypeScript). */
export type Messages = Record<MessageKey, string>;
export type Vars = Record<string, string | number>;

/** Chiavi plurali: `<base>.one` e `<base>.other`. */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer B}.other` ? B : never) : never;

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
}

export type I18n = {
  locale: Locale;
  /** Testo dal dizionario, con `{nome}` sostituiti da `vars`. */
  t: (key: MessageKey, vars?: Vars) => string;
  /** Plurale secondo la lingua (`{count}` è già nelle variabili, formattato). */
  tn: (key: PluralKey, count: number, vars?: Vars) => string;
  /**
   * Etichetta di un codice (formato, stato, stagione AniList…): `<gruppo>.<codice>`
   * se il dizionario la conosce, altrimenti il codice com'è; "—" se manca.
   */
  code: (group: string, value: string | null | undefined) => string;
  /** Messaggio arrivato dal server: chiave del dizionario se lo è, altrimenti com'è. */
  msg: (message: string) => string;
  f: Formatters;
};

const cache = new WeakMap<Messages, I18n>();

export function createI18n(locale: Locale, messages: Messages): I18n {
  const hit = cache.get(messages);
  if (hit) return hit;
  const has = (key: string): key is MessageKey => Object.hasOwn(messages, key);
  const plural = new Intl.PluralRules(locale);
  const t = (key: MessageKey, vars?: Vars) => interpolate(has(key) ? messages[key] : key, vars);
  const f = createFormatters(locale, t);
  const i18n: I18n = {
    locale,
    t,
    tn: (key, count, vars) => t(`${key}.${plural.select(count) === "one" ? "one" : "other"}` as MessageKey, { count: f.number(count), ...vars }),
    code: (group, value) => {
      if (!value) return "—";
      const key = `${group}.${value}`;
      return has(key) ? t(key) : value;
    },
    msg: (message) => (has(message) ? t(message) : message),
    f,
  };
  cache.set(messages, i18n);
  return i18n;
}
