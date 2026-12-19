import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/account/current";
import { refreshWatchlistIndex } from "@/server/watchlist";
import { visibleTitleStates } from "@/server/watchlist-index";

const Ids = z.array(z.coerce.number().int().positive().max(999_999_999)).min(1).max(50);

export async function GET(request: NextRequest) {
  const started = performance.now();
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const ids = Ids.safeParse(request.nextUrl.searchParams.get("ids")?.split(","));
  if (!ids.success) return new NextResponse(null, { status: 400 });
  const { states, refresh, pending } = visibleTitleStates(user, ids.data);
  if (refresh) after(() => refreshWatchlistIndex(user));
  return NextResponse.json({ states, pending }, {
    headers: {
      "Cache-Control": "private, no-store",
      "Server-Timing": `watchlist-states;dur=${(performance.now() - started).toFixed(2)}`,
    },
  });
}
