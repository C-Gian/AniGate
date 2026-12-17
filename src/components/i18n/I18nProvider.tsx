"use client";

import { createContext, useContext } from "react";
import { createI18n, type I18n, type Locale, type MessageKey, type Messages, type Vars } from "@/i18n";

/**
 * Lingua lato client (task 009): il layout passa la lingua e il suo solo
 * dizionario; i componenti client leggono `t()` con `useI18n()`.
 */
const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: React.ReactNode }) {
  return <I18nContext value={createI18n(locale, messages)}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error("useI18n fuori da I18nProvider");
  return i18n;
}

/** Testo tradotto dentro componenti condivisi tra server e client. */
export function T({ k, vars }: { k: MessageKey; vars?: Vars }) {
  return useI18n().t(k, vars);
}
