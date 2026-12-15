/** Stati standard di ogni sezione: caricamento, vuoto, errore (SPEC §10). */

export function LoadingState({ text = "Caricamento…" }: { text?: string }) {
  return (
    <p role="status" className="py-6 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-6 text-sm text-muted-foreground">{text}</p>;
}

export function ErrorState({ text = "Dati non disponibili in questo momento.", detail }: { text?: string; detail?: string }) {
  return (
    <div role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">
      <p>{text}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
