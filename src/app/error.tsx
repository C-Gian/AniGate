"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto my-16 max-w-md space-y-3 rounded-md border p-6 text-center">
      <h1 className="text-base font-semibold">Qualcosa è andato storto</h1>
      <p className="text-sm text-muted-foreground">Errore inatteso durante il caricamento della pagina.</p>
      <Button type="button" variant="secondary" onClick={reset}>
        Riprova
      </Button>
    </div>
  );
}
