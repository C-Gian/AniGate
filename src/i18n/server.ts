import { cache } from "react";
import { getCurrentUser } from "@/server/account/current";
import { getPreferences } from "@/server/preferences";
import { i18nFor } from "./dictionaries";
import { DEFAULT_LOCALE, type I18n, type Locale } from "./index";

/**
 * Lingua della richiesta (task 009): la preferenza `language` dell'utente
 * collegato, inglese senza sessione (accesso, registrazione). Una lettura per
 * richiesta (React `cache`).
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const user = await getCurrentUser();
  return user ? getPreferences(user.id).language : DEFAULT_LOCALE;
});

export const getI18n = cache(async (): Promise<I18n> => i18nFor(await getLocale()));
