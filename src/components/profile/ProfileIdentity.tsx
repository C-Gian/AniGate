"use client";

import { Check, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { updateDisplayNameAction } from "@/app/_actions/profile";
import { useI18n } from "@/components/i18n/I18nProvider";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/input";
import {
  AVATAR_EVENT,
  AVATAR_MAX_BYTES,
  AVATAR_SIZE,
  AVATAR_TYPES,
  AvatarError,
  deleteAvatar,
  loadAvatar,
  resizeAvatar,
  saveAvatar,
} from "@/lib/avatar-store";
import { cn } from "@/lib/utils";
import { UserAvatar } from "./UserAvatar";

type Message = { error: boolean; text: string } | null;

/**
 * Avatar del profilo modificabile sul posto (task 009): clic sull'immagine
 * (matita al passaggio) per sceglierne una nuova, cestino per toglierla.
 * Stesse regole di prima: PNG/JPG/WebP, massimo 5 MB, ridimensionata a
 * 256×256 nel browser e salvata solo in IndexedDB (mai sul server).
 */
function AvatarPicker({ userId, name, onMessage }: { userId: string; name: string; onMessage: (m: Message) => void }) {
  const { t, msg } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [hasImage, setHasImage] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = () => void loadAvatar(userId).then((url) => alive && setHasImage(url !== null));
    refresh();
    const onChange = (e: Event) => {
      if ((e as CustomEvent<string>).detail === userId) refresh();
    };
    window.addEventListener(AVATAR_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(AVATAR_EVENT, onChange);
    };
  }, [userId]);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await saveAvatar(userId, await resizeAvatar(file));
      onMessage({ error: false, text: t("avatar.saved") });
    } catch (error) {
      onMessage({ error: true, text: error instanceof AvatarError ? msg(error.message) : t("avatar.saveFailed") });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const onRemove = async () => {
    await deleteAvatar(userId);
    onMessage({ error: false, text: t("avatar.removed") });
  };

  return (
    <div className="group/avatar relative shrink-0" data-testid="avatar-editor">
      <label
        title={t("avatar.hint", { mb: AVATAR_MAX_BYTES / 1024 / 1024, size: AVATAR_SIZE })}
        className={cn(
          "relative block cursor-pointer rounded-full has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <UserAvatar userId={userId} name={name} size={96} />
        {/* Matita: sopra l'immagine al passaggio; sui dispositivi touch sempre visibile nell'angolo. */}
        <span
          aria-hidden
          className="absolute inset-0 grid place-items-center rounded-full bg-scrim/60 opacity-0 transition-opacity duration-150 group-hover/avatar:opacity-100 group-has-focus-visible/avatar:opacity-100 [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100"
        >
          <Pencil className="size-6 text-ink [@media(hover:none)]:absolute [@media(hover:none)]:right-0 [@media(hover:none)]:bottom-0 [@media(hover:none)]:size-7 [@media(hover:none)]:rounded-full [@media(hover:none)]:bg-surface-300 [@media(hover:none)]:p-1.5" />
        </span>
        <input
          ref={input}
          type="file"
          accept={AVATAR_TYPES.join(",")}
          aria-label={t("avatar.choose")}
          disabled={busy}
          onChange={(e) => void onPick(e.target.files?.[0])}
          className="sr-only"
        />
      </label>
      {hasImage && (
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("avatar.remove")}
          title={t("avatar.remove")}
          onClick={() => void onRemove()}
          className="absolute -bottom-1 -left-1 rounded-full border border-line-strong opacity-0 transition-opacity duration-150 group-hover/avatar:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Trash2 aria-hidden />
        </Button>
      )}
    </div>
  );
}

/**
 * Nick modificabile sul posto (task 009): matita accanto al nome; Invio o ✓
 * salvano, Esc o ✕ annullano. Stessa azione e stesse validazioni di prima
 * (task 013: nickname dell'account To:Tally, 3-30 caratteri).
 */
function EditableName({ value, onMessage }: { value: string; onMessage: (m: Message) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const pencil = useRef<HTMLButtonElement>(null);
  // Il nome può cambiare anche dal server (sync da un altro dispositivo).
  const [lastValue, setLastValue] = useState(value);
  if (lastValue !== value) {
    setLastValue(value);
    setShown(value);
  }

  useEffect(() => {
    if (editing) field.current?.select();
  }, [editing]);

  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => pencil.current?.focus());
  };

  const cancel = () => {
    setDraft(shown);
    onMessage(null);
    close();
  };

  const save = () =>
    start(async () => {
      const data = new FormData();
      data.set("displayName", draft);
      const result = await updateDisplayNameAction(null, data);
      if (result?.error) {
        onMessage({ error: true, text: result.error });
        return;
      }
      setShown(draft.trim());
      onMessage(result?.ok ? { error: false, text: result.ok } : null);
      close();
    });

  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="min-w-0 truncate text-display-lg" data-testid="profile-name">
          {shown}
        </h1>
        <Button
          ref={pencil}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("profile.editName")}
          title={t("profile.editName")}
          onClick={() => {
            setDraft(shown);
            setEditing(true);
          }}
          className="shrink-0 rounded-full text-ink-muted"
        >
          <Pencil aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex min-w-0 items-center gap-2"
      aria-label={t("profile.editName")}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input
        ref={field}
        name="displayName"
        aria-label={t("profile.displayName")}
        value={draft}
        required
        maxLength={30}
        disabled={pending}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          }
        }}
        className={cn(fieldClass, "h-12 max-w-md min-w-0 flex-1 text-title-lg font-extrabold")}
      />
      <Button type="submit" variant="primary" size="icon" aria-label={t("profile.saveName")} title={t("profile.saveName")} disabled={pending}>
        <Check aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={cancel} disabled={pending}>
        <X aria-hidden />
      </Button>
    </form>
  );
}

/** Intestazione del profilo (task 009): avatar e nick modificabili sul posto, con un solo messaggio di esito. */
export function ProfileIdentity({ userId, name, children }: { userId: string; name: string; children: React.ReactNode }) {
  const [message, setMessage] = useState<Message>(null);
  return (
    <div className="relative flex flex-wrap items-center gap-5">
      <AvatarPicker userId={userId} name={name} onMessage={setMessage} />
      <div className="min-w-0 flex-1 space-y-1">
        <EditableName value={name} onMessage={setMessage} />
        {children}
        {message && (
          <InlineMessage kind={message.error ? "error" : "ok"} className="pt-1">
            {message.text}
          </InlineMessage>
        )}
      </div>
    </div>
  );
}
