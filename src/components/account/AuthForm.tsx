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
    <form action={formAction} className="max-w-sm space-y-4" aria-label={register ? "Registrazione" : "Accesso"}>
      <div className="space-y-1">
        <Label htmlFor="username">Nome utente</Label>
        <Input id="username" name="username" autoComplete="username" required minLength={3} maxLength={32} />
      </div>
      <div className="space-y-1">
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
        <div className="space-y-1">
          <Label htmlFor="confirm">Ripeti la password</Label>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
        </div>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {register ? "Crea account" : "Entra"}
      </Button>
      <p className="text-sm text-muted-foreground">
        {register ? (
          <>
            Hai già un account? <Link href="/login" className="underline">Entra</Link>
          </>
        ) : (
          <>
            Non hai un account? <Link href="/register" className="underline">Registrati</Link>
          </>
        )}
      </p>
    </form>
  );
}
