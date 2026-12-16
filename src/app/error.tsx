"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto my-16 flex max-w-md flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong px-6 py-12 text-center">
      <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-surface-200 text-danger">
        <TriangleAlert className="size-6" />
      </span>
      <h1 className="text-title-lg">Qualcosa è andato storto</h1>
      <p className="text-ink-muted">Errore inatteso durante il caricamento della pagina.</p>
      <Button type="button" variant="soft" className="mt-2" onClick={reset}>
        Riprova
      </Button>
    </div>
  );
}
