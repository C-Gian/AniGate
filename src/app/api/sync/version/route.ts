import { NextResponse } from "next/server";
import { remoteVersion } from "@/server/sync/meta";

/** Contatore delle modifiche arrivate dalla sync (solo localhost, nessun dato utente). */
export function GET(): NextResponse {
  return NextResponse.json({ v: remoteVersion() }, { headers: { "Cache-Control": "no-store" } });
}
