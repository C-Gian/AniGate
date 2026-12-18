import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { AuthShell } from "@/components/account/AuthShell";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/account/current";
import { loginAction } from "../_actions/account";

/** Task 013: si entra con l'account To:Tally; l'account si crea dall'app To:Tally. */
export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const { t } = await getI18n();
  return (
    <AuthShell title={t("auth.signIn")} description={t("login.description")}>
      <AuthForm action={loginAction} />
    </AuthShell>
  );
}
