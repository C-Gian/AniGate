import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { AuthShell } from "@/components/account/AuthShell";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/account/current";
import { registerAction } from "../_actions/account";

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  const { t } = await getI18n();
  return (
    <AuthShell
      title={t("register.title")}
      description={t("register.description")}
    >
      <AuthForm mode="register" action={registerAction} />
    </AuthShell>
  );
}
