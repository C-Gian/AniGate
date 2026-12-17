import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { AuthShell } from "@/components/account/AuthShell";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/server/account/current";
import { countUsers } from "@/server/account/users";
import { loginAction } from "../_actions/account";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const hasUsers = countUsers() > 0;
  const { t } = await getI18n();
  return (
    <AuthShell
      title={t("auth.signIn")}
      description={hasUsers ? t("login.description") : t("login.noAccounts")}
    >
      <AuthForm mode="login" action={loginAction} />
      <p className="border-t border-line pt-5 text-caption text-ink-muted">
        {t("login.pairBefore")}{" "}
        <Link href="/pair" className="font-semibold text-brand hover:text-brand-hover">
          {t("login.pairLink")}
        </Link>{" "}
        {t("login.pairAfter")}
      </p>
    </AuthShell>
  );
}
