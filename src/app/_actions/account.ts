"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "@/server/account/current";
import { createSession, deleteSession } from "@/server/account/sessions";
import { AccountError, authenticate, registerUser } from "@/server/account/users";
import { syncNow } from "@/server/sync/signal";

/** Registrazione, login e logout (SPEC §18). */

export type FormState = { error?: string; ok?: string } | null;

const Credentials = z.object({ username: z.string().max(100), password: z.string().max(200) });

/** Al login si sincronizza subito (attesa massima, poi la sync continua da sola). */
const LOGIN_SYNC_WAIT_MS = 4_000;

function readCredentials(formData: FormData) {
  return Credentials.safeParse({ username: formData.get("username") ?? "", password: formData.get("password") ?? "" });
}

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = readCredentials(formData);
  if (!input.success) return { error: "Dati non validi." };
  if (input.data.password !== formData.get("confirm")) return { error: "Le due password non coincidono." };
  try {
    const user = await registerUser(input.data.username, input.data.password);
    await setSessionCookie(createSession(user.id));
  } catch (error) {
    if (error instanceof z.ZodError) return { error: error.issues.map((i) => i.message).join(" ") };
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  await syncNow("registrazione", LOGIN_SYNC_WAIT_MS);
  redirect("/");
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = readCredentials(formData);
  if (!input.success) return { error: "Dati non validi." };
  let user = await authenticate(input.data.username, input.data.password);
  if (!user) {
    // L'account potrebbe essere stato creato su un altro dispositivo associato e non ancora arrivato.
    await syncNow("login", LOGIN_SYNC_WAIT_MS);
    user = await authenticate(input.data.username, input.data.password);
  }
  if (!user) return { error: "Nome utente o password errati." };
  await setSessionCookie(createSession(user.id));
  await syncNow("login", LOGIN_SYNC_WAIT_MS);
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  deleteSession(await readSessionCookie());
  await clearSessionCookie();
  redirect("/login");
}
