"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/_actions/account";
import { changePasswordAction, updateDisplayNameAction } from "@/app/_actions/profile";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Feedback({ state }: { state: FormState }) {
  if (state?.error) return <InlineMessage kind="error">{state.error}</InlineMessage>;
  if (state?.ok) return <InlineMessage kind="ok">{state.ok}</InlineMessage>;
  return null;
}

/** Cambio nick (nome visualizzato, sincronizzato). */
export function DisplayNameForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState(updateDisplayNameAction, null);
  return (
    <form action={action} className="max-w-md space-y-4" aria-label="Modifica del nome visualizzato">
      <div className="space-y-1.5">
        <Label htmlFor="displayName">Nome visualizzato</Label>
        <Input id="displayName" name="displayName" defaultValue={value} required maxLength={40} />
        <p className="text-caption text-ink-subtle">Il nome utente per l&apos;accesso non cambia.</p>
      </div>
      <Feedback state={state} />
      <Button type="submit" variant="primary" disabled={pending}>
        Salva nome
      </Button>
    </form>
  );
}

/** Cambio password: serve quella attuale. */
export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2" aria-label="Cambio password">
      <div className="space-y-1.5 sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
        <Label htmlFor="current">Password attuale</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="next">Nuova password</Label>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Ripeti la nuova password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="space-y-3 sm:col-span-2">
        <Feedback state={state} />
        <Button type="submit" variant="primary" disabled={pending}>
          Cambia password
        </Button>
      </div>
    </form>
  );
}
