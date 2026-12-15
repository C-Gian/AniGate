import { isMockMode } from "@/server/env";
import { mockEpisodes, mockSrt } from "@/server/adapters/mock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

const notFound = () =>
  new Response("not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Endpoint del provider finto, attivi solo con ANISTREAM_MOCK=1:
 *   /api/mock/episodes/:anilistId → JSON episodi
 *   /api/mock/subs/:epId.srt      → sottotitoli SRT
 */
export async function GET(_request: Request, context: Context): Promise<Response> {
  if (!isMockMode()) return notFound();
  const [kind, arg] = (await context.params).path;

  if (kind === "episodes" && arg && /^\d+$/.test(arg)) {
    return Response.json(mockEpisodes(Number(arg)));
  }
  if (kind === "subs" && arg?.endsWith(".srt")) {
    return new Response(mockSrt(decodeURIComponent(arg.slice(0, -4))), {
      headers: { "Content-Type": "application/x-subrip; charset=utf-8" },
    });
  }
  return notFound();
}
