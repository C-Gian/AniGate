import { CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryEpisodesAction } from "@/app/_actions";
import { getI18n } from "@/i18n/server";

/** Stato "non disponibile" (SPEC §3.3–3.4) con pulsante riprova. */
export async function UnavailableNotice({ mediaId, anilistId, since }: { mediaId: number; anilistId: number; since: string }) {
  const { t, f } = await getI18n();
  return (
    <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-100 p-6 text-center">
      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-surface-200 text-warning">
        <CircleSlash className="size-6" />
      </span>
      <p className="text-title-sm">{t("unavailable.title")}</p>
      <p className="max-w-md text-body-sm text-ink-muted">
        {t("unavailable.text", { date: f.dateTime(since) })}
      </p>
      <form action={retryEpisodesAction}>
        <input type="hidden" name="mediaId" value={mediaId} />
        <input type="hidden" name="anilistId" value={anilistId} />
        <Button type="submit" variant="soft">
          {t("common.retry")}
        </Button>
      </form>
    </div>
  );
}
