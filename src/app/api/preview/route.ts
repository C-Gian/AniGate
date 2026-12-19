import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/account/current";
import { cachedSeasons, previewInfo } from "@/server/anilist/api";
import { getTitleState } from "@/server/watchlist";
import { staleSince } from "@/server/totally/read-cache";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const parsed = z.coerce.number().int().positive().safeParse(request.nextUrl.searchParams.get("id"));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const id = parsed.data;
  const seasons = cachedSeasons(id);
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 15_000);
    });
    const data = await Promise.race([
      Promise.all([previewInfo(id), getTitleState(user, id).catch(() => null)]),
      timeout,
    ]);
    if (!data) return new NextResponse(null, { status: 504 });
    const [info, list] = data;
    if (!info) return new NextResponse(null, { status: 404 });
    return NextResponse.json({ ...info, list, seasons, stale: staleSince() }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
