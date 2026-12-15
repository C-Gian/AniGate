import Link from "next/link";

type Props = { title: string; message: string; showHome?: boolean };

/** Pagina intera di stato (non trovato, non disponibile): mai schermate bianche. */
export function StatusPanel({ title, message, showHome = true }: Props) {
  return (
    <div className="mx-auto my-16 w-full max-w-md rounded-md border p-6 text-center">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      {showHome && (
        <Link href="/" className="mt-4 inline-block text-sm underline">
          Torna alla home
        </Link>
      )}
    </div>
  );
}
