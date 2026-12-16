"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { savePreferencesAction } from "@/app/_actions/sync";
import type { Preferences } from "@/server/preferences";

const QUALITY_LABELS: Record<Preferences["preferredQuality"], string> = {
  auto: "Automatica",
  "1080": "Fino a 1080p",
  "720": "Fino a 720p",
  "480": "Fino a 480p",
  "360": "Fino a 360p",
  "240": "Fino a 240p",
};

const CHECK = "flex cursor-pointer items-center gap-3 rounded-md border border-line bg-surface-0 px-3.5 py-3 text-body text-ink transition-colors hover:bg-surface-200";

/** Preferenze dell'account, sincronizzate con gli altri dispositivi. */
export function PreferencesForm({ value }: { value: Preferences }) {
  const [state, action, pending] = useActionState(savePreferencesAction, null);
  return (
    <form action={action} aria-label="Preferenze" className="max-w-md space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pref-quality">Qualità preferita</Label>
        <NativeSelect id="pref-quality" name="preferredQuality" defaultValue={value.preferredQuality}>
          {Object.entries(QUALITY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <label className={CHECK}>
        <input type="checkbox" className="size-4 accent-brand" name="autoplayNext" defaultChecked={value.autoplayNext} />
        Passa da solo all&apos;episodio successivo
      </label>
      <label className={CHECK}>
        <input type="checkbox" className="size-4 accent-brand" name="subtitlesEnabled" defaultChecked={value.subtitlesEnabled} />
        Sottotitoli attivi all&apos;avvio
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          Salva preferenze
        </Button>
        {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
        {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
      </div>
    </form>
  );
}
