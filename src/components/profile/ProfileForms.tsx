"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/_actions/account";
import { changePasswordAction } from "@/app/_actions/profile";
import { useI18n } from "@/components/i18n/I18nProvider";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Feedback({ state }: { state: FormState }) {
  if (state?.error) return <InlineMessage kind="error">{state.error}</InlineMessage>;
  if (state?.ok) return <InlineMessage kind="ok">{state.ok}</InlineMessage>;
  return null;
}

/** Cambio password: serve quella attuale (task 009: nelle Impostazioni, stessa logica). */
export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  const { t } = useI18n();
  return (
    <form action={action} className="grid max-w-2xl gap-4 sm:grid-cols-2" aria-label={t("password.label")}>
      <div className="space-y-1.5 sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
        <Label htmlFor="current">{t("password.current")}</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="next">{t("password.new")}</Label>
        <Input id="next" name="next" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">{t("password.repeat")}</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </div>
      <div className="space-y-3 sm:col-span-2">
        <Feedback state={state} />
        <Button type="submit" variant="primary" disabled={pending}>
          {t("password.submit")}
        </Button>
      </div>
    </form>
  );
}
