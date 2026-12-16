"use client";

import { useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
    <div className="space-y-4" data-testid="avatar-editor">
      <div className="flex flex-wrap items-center gap-5">
        <UserAvatar userId={userId} name={name} size={96} />
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <label
              className={cn(
                "inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-surface-200 px-4 text-body font-semibold text-ink transition-colors duration-150 hover:bg-surface-300 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
                busy && "pointer-events-none opacity-45",
              )}
            >
              <ImageUp aria-hidden className="size-4" />
              Scegli immagine
              <input
                ref={input}
                id="avatar-file"
                type="file"
                accept={AVATAR_TYPES.join(",")}
                aria-label="Scegli immagine profilo"
                disabled={busy}
                onChange={(e) => void onPick(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
            <Button type="button" variant="ghost" onClick={() => void onRemove()}>
              <Trash2 aria-hidden /> Rimuovi immagine
            </Button>
          </div>
          <p className="text-caption text-ink-subtle">
            PNG, JPG o WebP, massimo {AVATAR_MAX_BYTES / 1024 / 1024} MB; ridimensionata a {AVATAR_SIZE}×{AVATAR_SIZE}.
          </p>
        </div>
      </div>
      {message && <InlineMessage kind={message.error ? "error" : "ok"}>{message.text}</InlineMessage>}
    </div>
  );
}
