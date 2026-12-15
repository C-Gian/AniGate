"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BackupError, importBackup, MAX_BACKUP_BYTES, parseBackup } from "@/server/account/backup";
import { requireUser } from "@/server/account/current";
import { getDb } from "@/server/db/client";
import { getPreferences, PreferencesSchema, savePreferences } from "@/server/preferences";
import { pairWithDevice, SyncError } from "@/server/sync/client";
import { generatePairingCode, PAIRING_CODE_TTL_MS } from "@/server/sync/crypto";
import { parsePeerAddress } from "@/server/sync/net";
import { removePeer } from "@/server/sync/peers";
import { syncNow } from "@/server/sync/signal";
import { defaultSyncContext, getSyncState } from "@/server/sync/state";
import type { FormState } from "./account";

/** Impostazioni: preferenze, associazione dispositivi, sync manuale, backup (SPEC §18). */

export async function savePreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  // Il form ha solo alcune preferenze: le altre (player, notifiche per lista) restano com'erano.
  const parsed = PreferencesSchema.safeParse({
    ...getPreferences(user.id),
    preferredQuality: formData.get("preferredQuality"),
    autoplayNext: formData.get("autoplayNext") === "on",
    subtitlesEnabled: formData.get("subtitlesEnabled") === "on",
  });
  if (!parsed.success) return { error: "Preferenze non valide." };
  savePreferences(user.id, parsed.data);
  revalidatePath("/settings");
  return { ok: "Preferenze salvate." };
}

export async function generatePairingCodeAction(): Promise<void> {
  await requireUser();
  getSyncState().pairing = { code: generatePairingCode(), expiresAt: Date.now() + PAIRING_CODE_TTL_MS, attempts: 0 };
  revalidatePath("/settings");
}

export async function cancelPairingCodeAction(): Promise<void> {
  await requireUser();
  getSyncState().pairing = null;
  revalidatePath("/settings");
}

/**
 * Inserire il codice di un altro dispositivo non richiede login: su un PC nuovo
 * l'account arriva proprio da quel dispositivo (pagina /pair). Mostrare il
 * codice di QUESTO dispositivo invece sì (generatePairingCodeAction).
 */
export async function pairAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = z
    .object({ target: z.string().max(100), address: z.string().max(100), code: z.string().max(20) })
    .safeParse({ target: formData.get("target") ?? "", address: formData.get("address") ?? "", code: formData.get("code") ?? "" });
  if (!input.success) return { error: "Dati non validi." };
  const { target, address, code } = input.data;
  try {
    let host: string;
    let port: number;
    if (address.trim()) {
      ({ host, port } = parsePeerAddress(address));
    } else {
      const found = getSyncState().discovered.get(target);
      if (!found) return { error: "Scegli un dispositivo trovato in rete o scrivi il suo IP." };
      ({ host, port } = found);
    }
    const peer = await pairWithDevice(defaultSyncContext(), host, port, code);
    await syncNow("associazione", 10_000);
    revalidatePath("/settings");
    return { ok: `Associato a ${peer.name}.` };
  } catch (error) {
    if (error instanceof SyncError || error instanceof Error) return { error: error.message };
    throw error;
  }
}

export async function syncNowAction(): Promise<void> {
  await requireUser();
  await syncNow("manuale", 15_000);
  revalidatePath("/", "layout");
}

export async function removePeerAction(formData: FormData): Promise<void> {
  await requireUser();
  removePeer(getDb(), z.uuid().parse(formData.get("deviceId")));
  revalidatePath("/settings");
}

export async function importBackupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Scegli un file di backup (.json)." };
  if (file.size > MAX_BACKUP_BYTES) return { error: "File troppo grande (massimo 10 MB)." };
  try {
    const result = importBackup(user.id, parseBackup(await file.text()));
    revalidatePath("/", "layout");
    return { ok: `Backup importato: ${result.applied} elementi aggiornati.` };
  } catch (error) {
    if (error instanceof BackupError) return { error: error.message };
    throw error;
  }
}
