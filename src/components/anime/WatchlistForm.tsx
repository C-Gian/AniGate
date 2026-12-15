import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { setWatchlistAction } from "@/app/_actions";
import { WATCHLIST_LABELS, WATCHLIST_STATES, type WatchlistState } from "@/server/watchlist";

/** Pulsante watchlist: form con server action, nessuna logica nel componente. */
export function WatchlistForm({ mediaId, anilistId, state }: { mediaId: number; anilistId: number; state: WatchlistState | null }) {
  return (
    <form action={setWatchlistAction} className="flex items-end gap-2" aria-label="Watchlist">
      <input type="hidden" name="mediaId" value={mediaId} />
      <input type="hidden" name="anilistId" value={anilistId} />
      <div className="space-y-1">
        <Label htmlFor="wl-state">Watchlist</Label>
        <select id="wl-state" name="state" defaultValue={state ?? "planning"} className="h-9 rounded-md border bg-transparent px-2 text-sm">
          {WATCHLIST_STATES.map((s) => (
            <option key={s} value={s}>
              {WATCHLIST_LABELS[s]}
            </option>
          ))}
          {state && <option value="none">Rimuovi dalla watchlist</option>}
        </select>
      </div>
      <Button type="submit" variant="secondary">
        {state ? "Aggiorna" : "Aggiungi alla watchlist"}
      </Button>
      {state && <span className="text-sm text-muted-foreground">Ora: {WATCHLIST_LABELS[state]}</span>}
    </form>
  );
}
