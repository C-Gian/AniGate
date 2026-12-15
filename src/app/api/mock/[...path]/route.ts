import fs from "node:fs/promises";
import path from "node:path";
import { isMockMode } from "@/server/env";
import { mockEpisodes, mockSrt } from "@/server/adapters/mock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

const HLS_DIR = path.join(process.cwd(), "fixtures", "hls");
/** Solo questi file: niente path traversal. */
const HLS_FILE = /^(master\.m3u8|(240|380)\/(index\.m3u8|seg\d\.ts))$/;

const notFound = () =>
  new Response("not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Endpoint del provider finto, attivi solo con ANISTREAM_MOCK=1:
 *   /api/mock/episodes/:anilistId → JSON episodi
 *   /api/mock/subs/:epId.srt      → sottotitoli SRT
 *   /api/mock/hls/<file>          → stream HLS locale (fixtures/hls)
 */
export async function GET(_request: Request, context: Context): Promise<Response> {
  if (!isMockMode()) return notFound();
  const [kind, ...rest] = (await context.params).path;
  const arg = rest[0];

  if (kind === "episodes" && arg && /^\d+$/.test(arg)) {
    return Response.json(mockEpisodes(Number(arg)));
  }
  if (kind === "subs" && arg?.endsWith(".srt")) {
    return new Response(mockSrt(decodeURIComponent(arg.slice(0, -4))), {
      headers: { "Content-Type": "application/x-subrip; charset=utf-8" },
    });
  }
  if (kind === "hls") {
    const file = rest.join("/");
    if (!HLS_FILE.test(file)) return notFound();
    const body = await fs.readFile(path.join(HLS_DIR, file));
    const type = file.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t";
    return new Response(new Uint8Array(body), {
      headers: { "Content-Type": type, "Content-Length": String(body.length) },
    });
  }
  return notFound();
}
