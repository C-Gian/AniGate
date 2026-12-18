import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

/**
 * Finto To:Tally per lo smoke e2e (task 013, blocco I): attivo solo con
 * `TOTALLY_FAKE=1` (altrimenti 404), tutto in memoria, un solo account
 * (`e2e@anigate.local` / `password-e2e`). Copre solo le rotte che AniGate usa,
 * con le stesse forme del contratto; nessuna logica di To:Tally oltre il minimo.
 */

export const dynamic = "force-dynamic";

const EMAIL = "e2e@anigate.local";
const PASSWORD = "password-e2e";
const USER = { id: "e2e-user", email: EMAIL, displayName: "e2e" };

type Item = { id: string; mediaType: string; provider: string; externalId: string; status: string; lastActivityAtUtc: string };
type FakeState = {
  refresh: Set<string>;
  access: Set<string>;
  nickname: string;
  library: Item[];
  watched: Map<string, Set<string>>;
  playback: Map<string, { anilistId: number; episode: number; positionSeconds: number; durationSeconds: number | null; watchedAtUtc: string | null; updatedAtUtc: string }>;
  settings: Map<string, { key: string; value: string; updatedAtUtc: string }>;
  watchTime: Map<string, number>;
  events: Set<string>;
  extra: Map<number, { anilistId: number; state: string; createdAtUtc: string; updatedAtUtc: string }>;
};
type Holder = { __anigateFakeTotally?: FakeState };

function db(): FakeState {
  const h = globalThis as typeof globalThis & Holder;
  return (h.__anigateFakeTotally ??= {
    refresh: new Set(),
    access: new Set(),
    nickname: USER.displayName,
    library: [],
    watched: new Map(),
    playback: new Map(),
    settings: new Map(),
    watchTime: new Map(),
    events: new Set(),
    extra: new Map(),
  });
}

const now = () => new Date().toISOString();
const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
const empty = (status = 204) => new NextResponse(null, { status });
const problem = (status: number, title: string) => json({ title, status }, status);

function tokens() {
  const s = db();
  const accessToken = randomUUID();
  const refreshToken = randomUUID();
  s.access.add(accessToken);
  s.refresh.add(refreshToken);
  return {
    accessToken,
    expiresAtUtc: new Date(Date.now() + 15 * 60_000).toISOString(),
    refreshToken,
    refreshExpiresAtUtc: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    tokenType: "Bearer",
    user: { ...USER, displayName: s.nickname },
  };
}

async function body(req: NextRequest): Promise<Record<string, unknown>> {
  const data: unknown = await req.json().catch(() => ({}));
  return z.record(z.string(), z.unknown()).catch({}).parse(data);
}

const Playback = z.object({
  anilistId: z.number().int().positive(),
  episode: z.number().int().min(1),
  positionSeconds: z.number().min(0),
  durationSeconds: z.number().min(0).nullable(),
  watchedAtUtc: z.string().nullable(),
  updatedAtUtc: z.string(),
});

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<NextResponse> {
  if (process.env.TOTALLY_FAKE !== "1") return problem(404, "Not Found");
  const s = db();
  const parts = (await ctx.params).path;
  // TOTALLY_API_URL punta a /api/fake-totally: il client aggiunge /api/v1.
  if (parts[0] !== "api" || parts[1] !== "v1") return problem(404, "Not Found");
  const path = `/${parts.slice(2).join("/")}`;
  const method = req.method;
  const url = new URL(req.url);

  if (method === "POST" && path === "/auth/login") {
    const b = await body(req);
    return b.email === EMAIL && b.password === PASSWORD ? json(tokens()) : problem(401, "Invalid credentials");
  }
  if (method === "POST" && path === "/auth/refresh") {
    const b = await body(req);
    const token = typeof b.refreshToken === "string" ? b.refreshToken : "";
    if (!s.refresh.delete(token)) return problem(401, "Invalid refresh token");
    return json(tokens());
  }
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!s.access.has(bearer)) return problem(401, "Unauthorized");
  if (method === "POST" && path === "/auth/logout") {
    s.access.delete(bearer);
    return empty();
  }

  // Profilo e notifiche.
  if (method === "GET" && path === "/users/me/profile") return json({ displayName: s.nickname, nickname: s.nickname, email: EMAIL, createdAtUtc: "2026-01-01T00:00:00Z" });
  if (method === "PATCH" && path === "/users/me/profile/nickname") {
    const nickname = String((await body(req)).nickname ?? "").trim();
    if (!/^[\p{L}\p{N} ._-]{3,30}$/u.test(nickname)) return problem(400, "Invalid nickname");
    s.nickname = nickname;
    return json({ userId: USER.id, nickname, biography: null, email: EMAIL, createdAtUtc: "2026-01-01T00:00:00Z" });
  }
  if (method === "GET" && path === "/notifications") return json({ items: [], hasNextPage: false, unreadCount: 0 });
  if (method === "GET" && path === "/notifications/unread-count") return json({ unreadCount: 0 });
  if (method === "POST" && path.startsWith("/notifications/")) return empty();

  // Catalogo: nessuna stagione (i titoli restano non tradotti, nella extra-watchlist).
  let m = path.match(/^\/catalog\/anime\/tmdb\/tv:\d+$/);
  if (method === "GET" && m) return json({ typeSpecific: { seasons: [] } });
  m = path.match(/^\/catalog\/anime\/tmdb\/tv:\d+\/seasons\/\d+$/);
  if (method === "GET" && m) return json({ episodes: [] });

  // Libreria.
  if (method === "GET" && path === "/library") return json({ items: s.library, page: 1, pageSize: s.library.length, hasNextPage: false, totalCount: s.library.length });
  if (method === "GET" && path === "/library/by-catalog") {
    const item = s.library.find((i) => i.externalId === url.searchParams.get("externalId"));
    return item ? json(item) : problem(404, "Not Found");
  }
  if (method === "POST" && path === "/library") {
    const b = await body(req);
    const externalId = String(b.externalId ?? "");
    if (s.library.some((i) => i.externalId === externalId)) return problem(409, "Conflict");
    const item: Item = { id: randomUUID(), mediaType: "anime", provider: "tmdb", externalId, status: String(b.status ?? "planned"), lastActivityAtUtc: now() };
    s.library.push(item);
    return json(item, 201);
  }
  m = path.match(/^\/library\/([^/]+)(\/status|\/episodes\/watched|\/episodes\/watched\/details)?$/);
  if (m) {
    const item = s.library.find((i) => i.id === m?.[1]);
    if (!item) return problem(404, "Not Found");
    const watched = s.watched.get(item.id) ?? new Set<string>();
    s.watched.set(item.id, watched);
    if (method === "DELETE" && !m[2]) {
      s.library = s.library.filter((i) => i !== item);
      s.watched.delete(item.id);
      return empty();
    }
    if (method === "PATCH" && m[2] === "/status") {
      item.status = String((await body(req)).status ?? item.status);
      item.lastActivityAtUtc = now();
      return empty();
    }
    if (method === "GET" && m[2] === "/episodes/watched") return json([...watched]);
    if (method === "GET" && m[2] === "/episodes/watched/details") return json({ items: [...watched].map((trackingId) => ({ trackingId, watchedAtUtc: item.lastActivityAtUtc })) });
    if (method === "PUT" && m[2] === "/episodes/watched") {
      const b = await body(req);
      const ids = z.array(z.string()).catch([]).parse(b.episodeIds);
      for (const id of ids) if (b.watched === false) watched.delete(id);
      else watched.add(id);
      item.lastActivityAtUtc = now();
      return empty();
    }
  }

  // Modulo AniGate.
  if (method === "GET" && path === "/anigate/playback") {
    const limit = Number(url.searchParams.get("limit") ?? 50);
    const items = [...s.playback.values()].sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc)).slice(0, limit);
    return json({ items });
  }
  m = path.match(/^\/anigate\/playback\/(\d+)$/);
  if (method === "GET" && m) return json({ items: [...s.playback.values()].filter((p) => p.anilistId === Number(m?.[1])) });
  if (method === "PUT" && path === "/anigate/playback") {
    const items = z.array(Playback).safeParse((await body(req)).items);
    if (!items.success) return problem(400, "Invalid playback");
    for (const p of items.data) {
      const key = `${p.anilistId}:${p.episode}`;
      const old = s.playback.get(key);
      if (!old || old.updatedAtUtc <= p.updatedAtUtc) s.playback.set(key, { ...p, watchedAtUtc: old?.watchedAtUtc ?? p.watchedAtUtc });
    }
    return empty();
  }
  if (method === "GET" && path === "/anigate/settings") return json({ items: [...s.settings.values()] });
  m = path.match(/^\/anigate\/settings\/([^/]+)$/);
  if (m) {
    const key = decodeURIComponent(m[1]);
    if (method === "PUT") {
      s.settings.set(key, { key, value: String((await body(req)).value ?? ""), updatedAtUtc: now() });
      return empty();
    }
    if (method === "DELETE") {
      s.settings.delete(key);
      return empty();
    }
  }
  if (method === "POST" && path === "/anigate/watch-time") {
    const b = await body(req);
    const eventId = String(b.eventId ?? "");
    const day = String(b.day ?? "");
    if (!s.events.has(eventId)) {
      s.events.add(eventId);
      s.watchTime.set(day, (s.watchTime.get(day) ?? 0) + Number(b.seconds ?? 0));
    }
    return empty();
  }
  if (method === "GET" && path === "/anigate/watch-time") {
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "9999";
    return json({ items: [...s.watchTime].filter(([d]) => d >= from && d <= to).map(([day, seconds]) => ({ day, seconds })) });
  }
  if (method === "GET" && path === "/anigate/extra-watchlist") return json({ items: [...s.extra.values()] });
  m = path.match(/^\/anigate\/extra-watchlist\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === "PUT") {
      const old = s.extra.get(id);
      s.extra.set(id, { anilistId: id, state: String((await body(req)).state ?? "planning"), createdAtUtc: old?.createdAtUtc ?? now(), updatedAtUtc: now() });
      return empty();
    }
    if (method === "DELETE") {
      s.extra.delete(id);
      return empty();
    }
  }
  return problem(404, "Not Found");
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
