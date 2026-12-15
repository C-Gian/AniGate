import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { getCurrentUser } from "@/server/account/current";
import { countUsers } from "@/server/account/users";
import { loginAction } from "../_actions/account";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const hasUsers = countUsers() > 0;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Entra</h1>
      <p className="text-sm text-muted-foreground">
        {hasUsers
          ? "Account locale e privato. Con lo stesso account ritrovi i tuoi dati sugli altri dispositivi associati della rete di casa."
          : "Nessun account su questo dispositivo: registrati, oppure entra con un account creato su un dispositivo associato."}
      </p>
      <AuthForm mode="login" action={loginAction} />
      <p className="text-sm text-muted-foreground">
        Hai già un account su un altro PC della rete di casa?{" "}
        <Link href="/pair" className="underline">
          Associa questo dispositivo
        </Link>{" "}
        e poi entra con lo stesso account.
      </p>
    </div>
  );
}
