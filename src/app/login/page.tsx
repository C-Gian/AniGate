import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { AuthShell } from "@/components/account/AuthShell";
import { getCurrentUser } from "@/server/account/current";
import { countUsers } from "@/server/account/users";
import { loginAction } from "../_actions/account";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const hasUsers = countUsers() > 0;
  return (
    <AuthShell
      title="Entra"
      description={
        hasUsers
          ? "Account locale e privato. Con lo stesso account ritrovi i tuoi dati sugli altri dispositivi associati della rete di casa."
          : "Nessun account su questo dispositivo: registrati, oppure entra con un account creato su un dispositivo associato."
      }
    >
      <AuthForm mode="login" action={loginAction} />
      <p className="border-t border-line pt-5 text-caption text-ink-muted">
        Hai già un account su un altro PC della rete di casa?{" "}
        <Link href="/pair" className="font-semibold text-brand hover:text-brand-hover">
          Associa questo dispositivo
        </Link>{" "}
        e poi entra con lo stesso account.
      </p>
    </AuthShell>
  );
}
