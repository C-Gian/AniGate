"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { pairAction } from "@/app/_actions/sync";
import { AppLoader } from "@/components/brand/AppLoader";
import { useI18n } from "@/components/i18n/I18nProvider";

export type DiscoveredView = { deviceId: string; name: string; address: string };

/** Associa un altro dispositivo: scelto tra quelli trovati con mDNS o per IP, più il suo codice. */
export function PairForm({ discovered }: { discovered: DiscoveredView[] }) {
  const [state, action, pending] = useActionState(pairAction, null);
  const { t } = useI18n();
  return (
    <form action={action} aria-label={t("pair.label")} className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="pair-target">{t("pair.found")}</Label>
        <NativeSelect id="pair-target" name="target" defaultValue="">
          <option value="">{discovered.length > 0 ? t("pair.choose") : t("pair.noneFound")}</option>
          {discovered.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.name} ({d.address})
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pair-address">{t("pair.orIp")}</Label>
        <Input id="pair-address" name="address" placeholder={t("pair.ipPlaceholder")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pair-code">{t("pair.codeLabel")}</Label>
        <Input id="pair-code" name="code" placeholder="ABCD-EF23" required autoComplete="off" className="font-mono tracking-[.12em] uppercase" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending && <AppLoader size={18} />}
          {pending ? t("pair.pending") : t("pair.submit")}
        </Button>
        {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
        {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
      </div>
    </form>
  );
}
