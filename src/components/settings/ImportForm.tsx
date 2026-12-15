"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { importBackupAction } from "@/app/_actions/sync";

/** Import del backup JSON nell'account corrente. */
export function ImportForm() {
  const [state, action, pending] = useActionState(importBackupAction, null);
  return (
    <form action={action} aria-label="Importa backup" className="flex flex-wrap items-end gap-3 text-sm">
      <div className="space-y-1">
        <Label htmlFor="backup-file">File di backup (.json)</Label>
        <input id="backup-file" name="file" type="file" accept="application/json,.json" required />
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        Importa
      </Button>
      {state?.ok && <span role="status">{state.ok}</span>}
      {state?.error && (
        <span role="alert" className="text-destructive">
          {state.error}
        </span>
      )}
    </form>
  );
}
