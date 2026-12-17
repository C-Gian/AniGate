"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/account/current";
import { setDisplayName } from "@/server/account/profile";
import { AccountError, changePassword } from "@/server/account/users";
import type { FormState } from "./account";
import { serverText, serverTexts, text } from "./messages";

/**
 * Modifica profilo (task 006): nome visualizzato e password. L'immagine
 * profilo non ha azioni server: resta nel browser (IndexedDB).
 */

export async function updateDisplayNameAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  try {
    setDisplayName(user.id, String(formData.get("displayName") ?? ""));
  } catch (error) {
    if (error instanceof z.ZodError) return { error: await serverTexts(error.issues.map((i) => i.message)) };
    throw error;
  }
  revalidatePath("/", "layout");
  return { ok: await text("profile.nameSaved") };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const input = z
    .object({ current: z.string().max(200), next: z.string().max(200), confirm: z.string().max(200) })
    .safeParse({ current: formData.get("current") ?? "", next: formData.get("next") ?? "", confirm: formData.get("confirm") ?? "" });
  if (!input.success) return { error: await text("form.invalid") };
  if (input.data.next !== input.data.confirm) return { error: await text("password.mismatch") };
  try {
    await changePassword(user.id, input.data.current, input.data.next);
  } catch (error) {
    if (error instanceof z.ZodError) return { error: await serverTexts(error.issues.map((i) => i.message)) };
    if (error instanceof AccountError) return { error: await serverText(error.message) };
    throw error;
  }
  return { ok: await text("password.changed") };
}
