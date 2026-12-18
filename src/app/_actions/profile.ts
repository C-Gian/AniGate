"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { i18nFor } from "@/i18n/dictionaries";
import { requireUser } from "@/server/account/current";
import { setDisplayName } from "@/server/account/profile";
import { getPreferences, PreferencesSchema, savePreferences } from "@/server/preferences";
import { TotallyError } from "@/server/totally/client";
import type { FormState } from "./account";
import { serverTexts, text } from "./messages";

/**
 * Profilo e preferenze (task 013): il nick è il nome visualizzato
 * dell'account To:Tally; le preferenze stanno nelle impostazioni AniGate su
 * To:Tally. La password si cambia dall'app To:Tally. L'immagine profilo resta
 * nel browser (IndexedDB).
 */

export async function updateDisplayNameAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  try {
    await setDisplayName(user, String(formData.get("displayName") ?? ""));
  } catch (error) {
    if (error instanceof z.ZodError) return { error: await serverTexts(error.issues.map((i) => i.message)) };
    if (error instanceof TotallyError && error.status === 400) return { error: await text("profile.nicknameInvalid") };
    if (error instanceof TotallyError && error.status === 409) return { error: await text("profile.nicknameTaken") };
    if (error instanceof TotallyError) return { error: await text("totally.writeFailed", { error: error.message }) };
    throw error;
  }
  revalidatePath("/", "layout");
  return { ok: await text("profile.nameSaved") };
}

export async function savePreferencesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  // Il form ha lingua e opzioni del player (task 011: tutte).
  const parsed = PreferencesSchema.safeParse({
    ...(await getPreferences(user)),
    preferredQuality: formData.get("preferredQuality"),
    autoplay: formData.get("autoplay") === "on",
    autoplayNext: formData.get("autoplayNext") === "on",
    autoSkip: formData.get("autoSkip") === "on",
    subtitlesEnabled: formData.get("subtitlesEnabled") === "on",
    language: formData.get("language"),
  });
  if (!parsed.success) return { error: await text("prefs.invalid") };
  try {
    await savePreferences(user, parsed.data);
  } catch (error) {
    if (error instanceof TotallyError) return { error: await text("totally.writeFailed", { error: error.message }) };
    throw error;
  }
  // La lingua vale per tutta l'interfaccia (task 009): si ridisegna anche il layout.
  revalidatePath("/", "layout");
  return { ok: i18nFor(parsed.data.language).t("prefs.saved") };
}
