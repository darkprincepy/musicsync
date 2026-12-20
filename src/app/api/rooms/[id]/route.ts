import type { NextRequest } from "next/server";
import { failure, json, ROOM_ID } from "@/lib/http";
import { readRoom } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ROOM_ID.test(id)) return json({ error: "Bad room code" }, 400);
  const since = Number(req.nextUrl.searchParams.get("since") ?? -1);
  try {
    const state = await readRoom(id);
    if (!state) return json({ error: "Room not found" }, 404);
    if (state.v === since) return json({ changed: false, now: Date.now() });
    return json({ changed: true, state, now: Date.now() });
  } catch (e) {
    return failure(e);
  }
}
