import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "AniStream",
  description: "Catalogo e player locale.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="flex h-12 items-center border-b border-line bg-panel px-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <Image src="/logo.svg" alt="" width={22} height={22} priority />
            AniStream
          </Link>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
