"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/states/StateBlocks";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { pairAction } from "@/app/_actions/sync";

export type DiscoveredView = { deviceId: string; name: string; address: string };

/** Associa un altro dispositivo: scelto tra quelli trovati con mDNS o per IP, più il suo codice. */
export function PairForm({ discovered }: { discovered: DiscoveredView[] }) {
  const [state, action, pending] = useActionState(pairAction, null);
  return (
    <form action={action} aria-label="Associa dispositivo" className="grid max-w-2xl gap-4 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="pair-target">Dispositivo trovato in rete</Label>
        <NativeSelect id="pair-target" name="target" defaultValue="">
          <option value="">{discovered.length > 0 ? "— scegli —" : "nessuno trovato (usa l'IP)"}</option>
          {discovered.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.name} ({d.address})
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pair-address">Oppure IP dell&apos;altro dispositivo</Label>
        <Input id="pair-address" name="address" placeholder="192.168.1.20 oppure 192.168.1.20:3210" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pair-code">Codice mostrato sull&apos;altro dispositivo</Label>
        <Input id="pair-code" name="code" placeholder="ABCD-EF23" required autoComplete="off" className="font-mono tracking-[.12em] uppercase" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Associo…" : "Associa"}
        </Button>
        {state?.ok && <InlineMessage kind="ok">{state.ok}</InlineMessage>}
        {state?.error && <InlineMessage kind="error">{state.error}</InlineMessage>}
      </div>
    </form>
  );
}
