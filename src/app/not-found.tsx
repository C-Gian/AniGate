import { StatusPanel } from "@/components/StatusPanel";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return <StatusPanel title={t("notFound.title")} message={t("notFound.text")} />;
}
