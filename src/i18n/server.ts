import { cache } from "react";
import { getCurrentUser } from "@/server/account/current";
import { getPreferences } from "@/server/preferences";
import { i18nFor } from "./dictionaries";
import { DEFAULT_LOCALE, type I18n, type Locale } from "./index";

/**
 * Lingua della richiesta (task 009): la preferenza `language` dell'utente
 * collegato, inglese senza sessione (accesso). Una lettura per richiesta
 * (React `cache`). Task 013: dalle impostazioni AniGate su To:Tally; se non
 * risponde, la lingua predefinita.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const user = await getCurrentUser();
  if (!user) return DEFAULT_LOCALE;
  try {
    return (await getPreferences(user)).language;
  } catch {
    return DEFAULT_LOCALE;
  }
});

export const getI18n = cache(async (): Promise<I18n> => i18nFor(await getLocale()));
