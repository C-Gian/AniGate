"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pairAction } from "@/app/_actions/sync";

export type DiscoveredView = { deviceId: string; name: string; address: string };

/** Associa un altro dispositivo: scelto tra quelli trovati con mDNS o per IP, più il suo codice. */
export function PairForm({ discovered }: { discovered: DiscoveredView[] }) {
  const [state, action, pending] = useActionState(pairAction, null);
  return (
    <form action={action} aria-label="Associa dispositivo" className="space-y-3 text-sm">
      <div className="space-y-1">
        <Label htmlFor="pair-target">Dispositivo trovato in rete</Label>
        <select id="pair-target" name="target" defaultValue="" className="h-8 rounded-md border bg-transparent px-2">
          <option value="">{discovered.length > 0 ? "— scegli —" : "nessuno trovato (usa l'IP)"}</option>
          {discovered.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.name} ({d.address})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="pair-address">Oppure IP dell&apos;altro dispositivo</Label>
        <Input id="pair-address" name="address" placeholder="192.168.1.20 oppure 192.168.1.20:3210" className="max-w-xs" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="pair-code">Codice mostrato sull&apos;altro dispositivo</Label>
        <Input id="pair-code" name="code" placeholder="ABCD-EF23" required autoComplete="off" className="max-w-xs" />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Associo…" : "Associa"}
        </Button>
        {state?.ok && <span role="status">{state.ok}</span>}
        {state?.error && (
          <span role="alert" className="text-destructive">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
