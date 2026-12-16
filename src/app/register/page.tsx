import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { AuthShell } from "@/components/account/AuthShell";
import { getCurrentUser } from "@/server/account/current";
import { registerAction } from "../_actions/account";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <AuthShell
      title="Crea un account"
      description="L'account resta su questo PC e sui dispositivi che associ in Impostazioni. Nessun dato esce dalla rete di casa."
    >
      <AuthForm mode="register" action={registerAction} />
    </AuthShell>
  );
}
