"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AVATAR_MAX_BYTES, AVATAR_SIZE, AVATAR_TYPES, AvatarError, deleteAvatar, resizeAvatar, saveAvatar } from "@/lib/avatar-store";
import { UserAvatar } from "./UserAvatar";

/**
 * Immagine profilo (task 006): scelta, ridimensionata a 256×256 e salvata
 * solo in questo browser (IndexedDB). Non viene mai inviata al server: niente
 * form, niente server action, niente fetch.
 */
export function AvatarEditor({ userId, name }: { userId: string; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await saveAvatar(userId, await resizeAvatar(file));
      setMessage({ error: false, text: "Immagine salvata in questo browser." });
    } catch (error) {
      setMessage({ error: true, text: error instanceof AvatarError ? error.message : "Salvataggio non riuscito." });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const onRemove = async () => {
    await deleteAvatar(userId);
    setMessage({ error: false, text: "Immagine rimossa: torna l'iniziale del nome." });
  };

  return (
    <div className="space-y-3" data-testid="avatar-editor">
      <div className="flex items-center gap-4">
        <UserAvatar userId={userId} name={name} size={96} />
        <div className="space-y-2">
          <input
            ref={input}
            id="avatar-file"
            type="file"
            accept={AVATAR_TYPES.join(",")}
            aria-label="Scegli immagine profilo"
            disabled={busy}
            onChange={(e) => void onPick(e.target.files?.[0])}
            className="block text-sm"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => void onRemove()}>
            Rimuovi immagine
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        PNG, JPG o WebP, massimo {AVATAR_MAX_BYTES / 1024 / 1024} MB; ridimensionata a {AVATAR_SIZE}×{AVATAR_SIZE}. Resta solo in questo
        browser: non va sul server né sugli altri dispositivi.
      </p>
      {message && (
        <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-destructive" : ""}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
