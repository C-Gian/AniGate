"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/app/_actions/account";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
};

/** Form di accesso con l'account To:Tally (task 013): solo campi ed errori, la logica sta nella server action. */
export function AuthForm({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const { t } = useI18n();
  return (
    <form action={formAction} className="space-y-4" aria-label={t("login.label")}>
      <div className="space-y-1.5">
        <Label htmlFor="email">{t("auth.email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required maxLength={320} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">{t("auth.password")}</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {state?.error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-body-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="accent" size="lg" className="w-full" disabled={pending}>
        {t("auth.signIn")}
      </Button>
      <p className="text-center text-body-sm text-ink-muted">{t("auth.noAccountTotally")}</p>
    </form>
  );
}
