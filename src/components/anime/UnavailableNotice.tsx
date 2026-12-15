import { Button } from "@/components/ui/button";
import { retryEpisodesAction } from "@/app/_actions";
import { formatDateTime } from "@/lib/labels";

/** Stato "non disponibile" (SPEC §3.3–3.4) con pulsante riprova. */
export function UnavailableNotice({ mediaId, anilistId, since }: { mediaId: number; anilistId: number; since: string }) {
  return (
    <div role="alert" className="space-y-2 rounded-md border p-3 text-sm">
      <p>Nessuna sorgente ha episodi per questo titolo (controllato il {formatDateTime(since)}).</p>
      <p className="text-muted-foreground">Si riprova da solo dopo 24 ore, oppure subito con il pulsante.</p>
      <form action={retryEpisodesAction}>
        <input type="hidden" name="mediaId" value={mediaId} />
        <input type="hidden" name="anilistId" value={anilistId} />
        <Button type="submit" variant="secondary" size="sm">
          Riprova
        </Button>
      </form>
    </div>
  );
}
