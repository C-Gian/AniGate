"use client";

import { TriangleAlert } from "lucide-react";
import { useI18n } from "@/components/i18n/I18nProvider";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="mx-auto my-16 flex max-w-md flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-surface-200 text-danger">
        <TriangleAlert className="size-6" />
      </span>
      <h1 className="text-title-lg">{t("error.title")}</h1>
      <p className="text-ink-muted">{t("error.text")}</p>
      <Button type="button" variant="soft" className="mt-2" onClick={reset}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
