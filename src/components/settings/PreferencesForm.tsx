"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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

/** Preferenze dell'account, sincronizzate con gli altri dispositivi. */
export function PreferencesForm({ value }: { value: Preferences }) {
  const [state, action, pending] = useActionState(savePreferencesAction, null);
  return (
    <form action={action} aria-label="Preferenze" className="space-y-3 text-sm">
      <div className="space-y-1">
        <Label htmlFor="pref-quality">Qualità preferita</Label>
        <select
          id="pref-quality"
          name="preferredQuality"
          defaultValue={value.preferredQuality}
          className="h-8 rounded-md border bg-transparent px-2"
        >
          {Object.entries(QUALITY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="autoplayNext" defaultChecked={value.autoplayNext} />
        Passa da solo all&apos;episodio successivo
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="subtitlesEnabled" defaultChecked={value.subtitlesEnabled} />
        Sottotitoli attivi all&apos;avvio
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>
          Salva preferenze
        </Button>
        {state?.ok && <span role="status">{state.ok}</span>}
        {state?.error && (
          <span role="alert" className="text-destructive">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
