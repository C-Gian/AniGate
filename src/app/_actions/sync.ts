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
import { i18nFor } from "@/i18n/dictionaries";
import type { FormState } from "./account";
import { serverText, text } from "./messages";

/** Impostazioni: preferenze, associazione dispositivi, sync manuale, backup (SPEC §18). */

export async function savePreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  // Il form ha lingua e opzioni del player (task 011: tutte); le altre (notifiche per lista) restano com'erano.
  const parsed = PreferencesSchema.safeParse({
    ...getPreferences(user.id),
    preferredQuality: formData.get("preferredQuality"),
    autoplay: formData.get("autoplay") === "on",
    autoplayNext: formData.get("autoplayNext") === "on",
    autoSkip: formData.get("autoSkip") === "on",
    subtitlesEnabled: formData.get("subtitlesEnabled") === "on",
    language: formData.get("language"),
  });
  if (!parsed.success) return { error: await text("prefs.invalid") };
  savePreferences(user.id, parsed.data);
  // La lingua vale per tutta l'interfaccia (task 009): si ridisegna anche il layout.
  revalidatePath("/", "layout");
  return { ok: i18nFor(parsed.data.language).t("prefs.saved") };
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
  if (!input.success) return { error: await text("form.invalid") };
  const { target, address, code } = input.data;
  try {
    let host: string;
    let port: number;
    if (address.trim()) {
      ({ host, port } = parsePeerAddress(address));
    } else {
      const found = getSyncState().discovered.get(target);
      if (!found) return { error: await text("pair.chooseDevice") };
      ({ host, port } = found);
    }
    const peer = await pairWithDevice(defaultSyncContext(), host, port, code);
    await syncNow("associazione", 10_000);
    revalidatePath("/settings");
    return { ok: await text("pair.done", { name: peer.name }) };
  } catch (error) {
    if (error instanceof SyncError || error instanceof Error) return { error: await serverText(error.message) };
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
  if (!(file instanceof File) || file.size === 0) return { error: await text("backup.chooseFile") };
  if (file.size > MAX_BACKUP_BYTES) return { error: await text("backup.tooLarge") };
  try {
    const result = importBackup(user.id, parseBackup(await file.text()));
    revalidatePath("/", "layout");
    return { ok: await text("backup.imported", { n: result.applied }) };
  } catch (error) {
    if (error instanceof BackupError) return { error: await serverText(error.message) };
    throw error;
  }
}
