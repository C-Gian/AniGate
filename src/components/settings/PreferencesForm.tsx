"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { savePreferencesAction } from "@/app/_actions/profile";
import { useI18n } from "@/components/i18n/I18nProvider";
import { LOCALES } from "@/i18n";
import type { Preferences } from "@/server/preferences";

const QUALITIES: Preferences["preferredQuality"][] = ["auto", "1080", "720", "480", "360", "240"];
/** Nome di ogni lingua nella lingua stessa (task 009). */
const LANGUAGE_NAMES: Record<Preferences["language"], string> = { en: "English", it: "Italiano" };

const CHECK = "flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface-0 px-3.5 py-3 text-body text-ink transition-colors hover:bg-surface-200";

/** Toggle della riga sotto il player (stesse preferenze, stessi nomi): Auto play, Auto next, Auto skip. */
const PLAYER_TOGGLES = [
  { name: "autoplay", label: "player.autoplay", hint: "player.autoplayHint" },
  { name: "autoplayNext", label: "player.autoNext", hint: "player.autoNextHint" },
  { name: "autoSkip", label: "player.autoSkip", hint: "player.autoSkipHint" },
] as const;

/**
 * Preferenze dell'account, sincronizzate con gli altri dispositivi. Task 011:
 * nella sezione Player tutte le opzioni del player (qualità, Auto play, Auto
 * next, Auto skip, sottotitoli all'avvio): sono le stesse preferenze dei
 * toggle sotto il player, cambiarle qui le cambia anche lì.
 */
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
      <fieldset className="space-y-3 border-t border-line pt-4" data-testid="prefs-player">
        <legend className="float-left mb-3 w-full text-title-sm">{t("prefs.player")}</legend>
        <div className="clear-both space-y-1.5">
          <Label htmlFor="pref-quality">{t("prefs.quality")}</Label>
          <NativeSelect id="pref-quality" name="preferredQuality" defaultValue={value.preferredQuality}>
            {QUALITIES.map((q) => (
              <option key={q} value={q}>
                {q === "auto" ? t("prefs.qualityAuto") : t("prefs.qualityUpTo", { height: q })}
              </option>
            ))}
          </NativeSelect>
        </div>
        {PLAYER_TOGGLES.map((o) => (
          <label key={o.name} className={CHECK}>
            <input type="checkbox" className="size-4 shrink-0 accent-brand" name={o.name} defaultChecked={value[o.name]} />
            <span className="space-y-0.5">
              <span className="block">{t(o.label)}</span>
              <span className="block text-caption text-ink-muted">{t(o.hint)}</span>
            </span>
          </label>
        ))}
        <label className={CHECK}>
          <input type="checkbox" className="size-4 accent-brand" name="subtitlesEnabled" defaultChecked={value.subtitlesEnabled} />
          {t("prefs.subtitles")}
        </label>
      </fieldset>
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
