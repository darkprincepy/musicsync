import type { NextRequest } from "next/server";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; items: string[] }>();
const TTL_MS = 10 * 60 * 1000;

/**
 * Type-ahead suggestions from YouTube's public autocomplete. It costs no API
 * quota, so the UI can call it on every keystroke.
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 1) return json({ items: [] });

  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json({ items: hit.items });

  try {
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&q=${encodeURIComponent(q)}`,
      { signal: AbortSignal.timeout(2500), cache: "no-store" },
    );
    const data = (await res.json()) as [string, string[]];
    const items = Array.isArray(data?.[1]) ? data[1].filter((x) => typeof x === "string").slice(0, 8) : [];
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), items });
    return json({ items });
  } catch {
    return json({ items: [] });
  }
}
