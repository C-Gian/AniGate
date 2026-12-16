"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/app/_actions/account";

type Props = {
  mode: "login" | "register";
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
};

/** Form di accesso / registrazione: solo campi ed errori, la logica sta nelle server action. */
export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const register = mode === "register";
  return (
    <form action={formAction} className="space-y-4" aria-label={register ? "Registrazione" : "Accesso"}>
      <div className="space-y-1.5">
        <Label htmlFor="username">Nome utente</Label>
        <Input id="username" name="username" autoComplete="username" required minLength={3} maxLength={32} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          required
          minLength={register ? 8 : 1}
        />
      </div>
      {register && (
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Ripeti la password</Label>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
        </div>
      )}
      {state?.error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-body-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="accent" size="lg" className="w-full" disabled={pending}>
        {register ? "Crea account" : "Entra"}
      </Button>
      <p className="text-center text-body-sm text-ink-muted">
        {register ? (
          <>
            Hai già un account? <Link href="/login" className="font-semibold text-ink hover:text-brand">Entra</Link>
          </>
        ) : (
          <>
            Non hai un account? <Link href="/register" className="font-semibold text-ink hover:text-brand">Registrati</Link>
          </>
        )}
      </p>
    </form>
  );
}
