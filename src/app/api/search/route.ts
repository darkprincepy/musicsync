import type { NextRequest } from "next/server";
import { failure, json } from "@/lib/http";
import { searchSpotify } from "@/lib/spotify";
import { searchYouTube } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
  const source = req.nextUrl.searchParams.get("source") === "spotify" ? "spotify" : "youtube";
  if (q.length < 2) return json({ items: [] });
  try {
    const items = source === "spotify" ? await searchSpotify(q) : await searchYouTube(q);
    return json({ items });
  } catch (e) {
    return failure(e);
  }
}
