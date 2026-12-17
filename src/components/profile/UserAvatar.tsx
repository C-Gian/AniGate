"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { AVATAR_EVENT, loadAvatar } from "@/lib/avatar-store";

/**
 * Avatar dell'account: l'immagine salvata in questo browser (IndexedDB) o,
 * se manca, l'iniziale del nome visualizzato. Non chiede nulla al server.
 */
export function UserAvatar({ userId, name, size = 32 }: { userId: string; name: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const { t } = useI18n();
  useEffect(() => {
    let alive = true;
    const refresh = () => void loadAvatar(userId).then((url) => alive && setSrc(url));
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
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span
      data-testid="avatar"
      data-has-image={src ? "true" : "false"}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface-300 font-extrabold text-ink"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {src ? (
        <Image src={src} alt={t("avatar.alt", { name })} width={size} height={size} unoptimized className="size-full object-cover" />
      ) : (
        <span aria-label={t("avatar.initial", { name })}>{initial}</span>
      )}
    </span>
  );
}
