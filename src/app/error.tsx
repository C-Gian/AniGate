"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto my-16 w-full max-w-md rounded border border-line bg-panel p-6 text-center">
      <h1 className="text-base font-semibold">Qualcosa è andato storto</h1>
      <p className="mt-2 text-sm text-mute">Errore inatteso durante il caricamento della pagina.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded border border-line px-3 py-1.5 text-sm hover:border-accent"
      >
        Riprova
      </button>
    </div>
  );
}
