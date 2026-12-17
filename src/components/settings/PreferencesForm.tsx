"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { savePreferencesAction } from "@/app/_actions/sync";
import { useI18n } from "@/components/i18n/I18nProvider";
import { LOCALES } from "@/i18n";
import type { Preferences } from "@/server/preferences";

const QUALITIES: Preferences["preferredQuality"][] = ["auto", "1080", "720", "480", "360", "240"];
/** Nome di ogni lingua nella lingua stessa (task 009). */
const LANGUAGE_NAMES: Record<Preferences["language"], string> = { en: "English", it: "Italiano" };

const CHECK = "flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface-0 px-3.5 py-3 text-body text-ink transition-colors hover:bg-surface-200";

/** Preferenze dell'account, sincronizzate con gli altri dispositivi. */
export function PreferencesForm({ value }: { value: Preferences }) {
  const [state, action, pending] = useActionState(savePreferencesAction, null);
  const { t } = useI18n();
  return (
    <form action={action} aria-label={t("settings.prefs")} className="max-w-md space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pref-language">{t("prefs.language")}</Label>
        <NativeSelect id="pref-language" name="language" defaultValue={value.language} data-testid="language-select">
          {LOCALES.map((l) => (
            <option key={l} value={l} lang={l}>
              {LANGUAGE_NAMES[l]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pref-quality">{t("prefs.quality")}</Label>
        <NativeSelect id="pref-quality" name="preferredQuality" defaultValue={value.preferredQuality}>
          {QUALITIES.map((q) => (
            <option key={q} value={q}>
              {q === "auto" ? t("prefs.qualityAuto") : t("prefs.qualityUpTo", { height: q })}
            </option>
          ))}
        </NativeSelect>
      </div>
      <label className={CHECK}>
        <input type="checkbox" className="size-4 accent-brand" name="autoplayNext" defaultChecked={value.autoplayNext} />
        {t("prefs.autoNext")}
      </label>
      <label className={CHECK}>
        <input type="checkbox" className="size-4 accent-brand" name="subtitlesEnabled" defaultChecked={value.subtitlesEnabled} />
        {t("prefs.subtitles")}
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {t("prefs.save")}
        </Button>
        {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
        {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
      </div>
    </form>
  );
}
