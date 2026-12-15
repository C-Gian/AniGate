import Link from "next/link";

type Props = { title: string; message: string; showHome?: boolean };

/** Stato vuoto / di errore: mai schermate bianche (SPEC §10). */
export function StatusPanel({ title, message, showHome = true }: Props) {
  return (
    <div className="mx-auto my-16 w-full max-w-md rounded border border-line bg-panel p-6 text-center">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-mute">{message}</p>
      {showHome && (
        <Link href="/" className="mt-4 inline-block text-sm text-accent hover:underline">
          Torna alla home
        </Link>
      )}
    </div>
  );
}
