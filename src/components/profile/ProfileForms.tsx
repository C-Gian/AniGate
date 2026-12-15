"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/_actions/account";
import { changePasswordAction, updateDisplayNameAction } from "@/app/_actions/profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Feedback({ state }: { state: FormState }) {
  if (state?.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p role="status" className="text-sm">
        {state.ok}
      </p>
    );
  return null;
}

/** Cambio nick (nome visualizzato, sincronizzato). */
export function DisplayNameForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState(updateDisplayNameAction, null);
  return (
    <form action={action} className="max-w-sm space-y-3" aria-label="Modifica del nome visualizzato">
      <div className="space-y-1">
        <Label htmlFor="displayName">Nome visualizzato</Label>
        <Input id="displayName" name="displayName" defaultValue={value} required maxLength={40} />
        <p className="text-xs text-muted-foreground">Il nome utente per l&apos;accesso non cambia.</p>
      </div>
      <Feedback state={state} />
      <Button type="submit" disabled={pending}>
        Salva nome
      </Button>
    </form>
  );
}

/** Cambio password: serve quella attuale. */
export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="max-w-sm space-y-3" aria-label="Cambio password">
      <div className="space-y-1">
        <Label htmlFor="current">Password attuale</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="next">Nuova password</Label>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="confirm">Ripeti la nuova password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <Feedback state={state} />
      <Button type="submit" disabled={pending}>
        Cambia password
      </Button>
    </form>
  );
}
