import Image from "next/image";
import Link from "next/link";
import { isMockMode } from "@/server/env";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const mock = isMockMode();
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-4 px-4 py-16 text-center">
      <Image src="/logo.svg" alt="AniStream" width={64} height={64} priority />
      <h1 className="text-2xl font-semibold tracking-tight">AniStream</h1>
      <p className="text-sm text-mute">Catalogo e player locale. Gira solo su localhost.</p>
      {mock ? (
        <Link
          href="/watch/1/1"
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-bg hover:opacity-90"
        >
          Apri episodio mock
        </Link>
      ) : (
        <p className="text-xs text-mute">Modalità mock disattivata.</p>
      )}
    </section>
  );
}
