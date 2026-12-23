import type { NextRequest } from "next/server";
import { failure, json } from "@/lib/http";
import { searchSpotify } from "@/lib/spotify";
import { searchYouTube } from "@/lib/youtube";

export const dynamic = "force-dynamic";

// Small in-memory cache so repeated or live-typed queries do not burn YouTube API quota.
const cache = new Map<string, { at: number; items: unknown }>();
const TTL_MS = 15 * 60 * 1000;

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
  const source = req.nextUrl.searchParams.get("source") === "spotify" ? "spotify" : "youtube";
  if (q.length < 2) return json({ items: [] });
  // top=1: only the best match (used when a suggestion is tapped), so one tap costs one search.
  const top = req.nextUrl.searchParams.get("top") === "1";
  const key = `${source}:${top ? "top:" : ""}${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json({ items: hit.items });
  try {
    let items = source === "spotify" ? await searchSpotify(q) : await searchYouTube(q, top ? 5 : 15);
    if (top) items = items.slice(0, 1);
    if (cache.size > 300) cache.clear();
    cache.set(key, { at: Date.now(), items });
    return json({ items });
  } catch (e) {
    return failure(e);
  }
}
