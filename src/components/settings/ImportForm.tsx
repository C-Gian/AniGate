"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Label } from "@/components/ui/label";
import { importBackupAction } from "@/app/_actions/sync";
import { AppLoader } from "@/components/brand/AppLoader";
import { useI18n } from "@/components/i18n/I18nProvider";

/** Import del backup JSON nell'account corrente. */
export function ImportForm() {
  const [state, action, pending] = useActionState(importBackupAction, null);
  const { t } = useI18n();
  return (
    <form action={action} aria-label={t("backup.importLabel")} className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="backup-file">{t("backup.file")}</Label>
        <input
          id="backup-file"
          name="file"
          type="file"
          accept="application/json,.json"
          required
          className="block text-body-sm text-ink-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-200 file:px-4 file:text-body-sm file:font-semibold file:text-ink hover:file:bg-surface-300"
        />
      </div>
      <Button type="submit" variant="soft" disabled={pending}>
        {pending && <AppLoader size={18} />}
        {t("backup.import")}
      </Button>
      {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
      {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
    </form>
  );
}
