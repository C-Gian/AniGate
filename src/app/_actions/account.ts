"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { clearSessionCookie, readSessionCookie, setSessionCookie } from "@/server/account/current";
import { createSession, endSession } from "@/server/account/sessions";
import { loginRequest, TotallyError } from "@/server/totally/client";
import { text } from "./messages";

/** Login e logout con l'account To:Tally (task 013): niente registrazione in AniGate. */

export type FormState = { error?: string; ok?: string } | null;

const Credentials = z.object({ email: z.string().trim().min(3).max(320), password: z.string().min(1).max(200) });

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = Credentials.safeParse({ email: formData.get("email") ?? "", password: formData.get("password") ?? "" });
  if (!input.success) return { error: await text("form.invalid") };
  try {
    const tokens = await loginRequest(input.data.email, input.data.password);
    await setSessionCookie(createSession(tokens));
  } catch (error) {
    if (!(error instanceof TotallyError)) throw error;
    if (error.status === 400 || error.status === 401) return { error: await text("auth.wrongCredentials") };
    if (error.status === 429) return { error: await text("auth.tooManyAttempts") };
    if (error.kind === "network" || error.kind === "timeout" || error.status === 503) return { error: await text("auth.unreachable") };
    return { error: await text("auth.failed", { status: error.status ?? error.kind }) };
  }
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  await endSession(await readSessionCookie());
  await clearSessionCookie();
  redirect("/login");
}
