import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/account/sessions";
import { handleSuggest } from "@/server/suggest";

/** Risultati istantanei della ricerca dell'header (task 008): solo localhost, solo con sessione. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { status, body } = await handleSuggest(request.cookies.get(SESSION_COOKIE)?.value, request.nextUrl.searchParams);
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
