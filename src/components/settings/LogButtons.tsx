"use client";

import { useState } from "react";
import { clearAppLogAction } from "@/app/_actions/log";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";

export function CopyLogButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"copied" | "failed">();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };
  return (
    <div className="flex items-center gap-2">
      <Button type="button" size="sm" variant="soft" onClick={copy} disabled={!text}>{t("logs.copy")}</Button>
      {status && <span role="status" className="text-caption">{t(status === "copied" ? "logs.copied" : "logs.copyFailed")}</span>}
    </div>
  );
}

export function ClearLogButton() {
  const { t } = useI18n();
  return (
    <form action={clearAppLogAction} onSubmit={(event) => {
      if (!window.confirm(t("logs.confirmClear"))) event.preventDefault();
    }}>
      <Button type="submit" size="sm" variant="danger">{t("logs.clear")}</Button>
    </form>
  );
}
