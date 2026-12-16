"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Label } from "@/components/ui/label";
import { importBackupAction } from "@/app/_actions/sync";

/** Import del backup JSON nell'account corrente. */
export function ImportForm() {
  const [state, action, pending] = useActionState(importBackupAction, null);
  return (
    <form action={action} aria-label="Importa backup" className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="backup-file">File di backup (.json)</Label>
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
        Importa
      </Button>
      {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
      {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
    </form>
  );
}
