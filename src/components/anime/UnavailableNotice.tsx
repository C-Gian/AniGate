import { CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryEpisodesAction } from "@/app/_actions";
import { formatDateTime } from "@/lib/labels";

/** Stato "non disponibile" (SPEC §3.3–3.4) con pulsante riprova. */
export function UnavailableNotice({ mediaId, anilistId, since }: { mediaId: number; anilistId: number; since: string }) {
  return (
    <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-100 p-6 text-center">
      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-surface-200 text-warning">
        <CircleSlash className="size-6" />
      </span>
      <p className="text-title-sm">Nessuna sorgente ha episodi per questo titolo</p>
      <p className="max-w-md text-body-sm text-ink-muted">
        Controllato il <span className="font-mono">{formatDateTime(since)}</span>. Si riprova da solo dopo 24 ore, oppure subito con il pulsante.
      </p>
      <form action={retryEpisodesAction}>
        <input type="hidden" name="mediaId" value={mediaId} />
        <input type="hidden" name="anilistId" value={anilistId} />
        <Button type="submit" variant="soft">
          Riprova
        </Button>
      </form>
    </div>
  );
}
