import { NextResponse, type NextRequest } from "next/server";
import { exportBackup } from "@/server/account/backup";
import { SESSION_COOKIE, userForSession } from "@/server/account/sessions";

/** Impostazioni → "Esporta JSON": backup dei dati dell'account della sessione. */
export function GET(request: NextRequest): NextResponse {
  const user = userForSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "accesso richiesto" }, { status: 401 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(exportBackup(user.id, user.username), null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="anistream-${user.username}-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
