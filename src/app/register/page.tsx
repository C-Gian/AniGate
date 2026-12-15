import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { getCurrentUser } from "@/server/account/current";
import { registerAction } from "../_actions/account";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Crea un account</h1>
      <p className="text-sm text-muted-foreground">
        L&apos;account resta su questo PC e sui dispositivi che associ in Impostazioni. Nessun dato esce dalla rete di casa.
      </p>
      <AuthForm mode="register" action={registerAction} />
    </div>
  );
}
