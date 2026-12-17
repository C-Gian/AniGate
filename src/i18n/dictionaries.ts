import { en } from "./en";
import { it } from "./it";
import { createI18n, type I18n, type Locale, type Messages } from "./index";

/** Dizionari (lato server e test): il client riceve solo quello attivo. */
export const DICTIONARIES: Record<Locale, Messages> = { en, it };

export const i18nFor = (locale: Locale): I18n => createI18n(locale, DICTIONARIES[locale]);
