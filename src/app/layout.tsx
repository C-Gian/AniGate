import type { Metadata } from "next";
import { connection } from "next/server";
import { MainNav } from "@/components/layout/MainNav";
import { unseenCount } from "@/server/notifications";
import "./globals.css";

export const metadata: Metadata = {
  title: "AniStream",
  description: "Catalogo e player locale.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Rendering sempre dinamico: il nonce CSP cambia a ogni richiesta (SPEC §9.1).
  await connection();
  let unseen = 0;
  try {
    unseen = unseenCount();
  } catch {
    unseen = 0;
  }
  return (
    <html lang="it" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col">
        <MainNav unseen={unseen} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
