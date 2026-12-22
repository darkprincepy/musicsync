import type { NextRequest } from "next/server";
import { failure, json, ROOM_ID } from "@/lib/http";
import { readRoom } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 25;

/** How long a request may wait for a change, and how often it re-checks the room. */
const MAX_WAIT_MS = 8000;
const CHECK_EVERY_MS = 250;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Long-poll: with `?since=<v>&wait=1` the request is held open until the room
 * changes (or ~8s pass), so a command reaches every device within a fraction of
 * a second instead of waiting for the next fixed poll tick.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ROOM_ID.test(id)) return json({ error: "Bad room code" }, 400);
  const since = Number(req.nextUrl.searchParams.get("since") ?? -1);
  const wait = req.nextUrl.searchParams.get("wait") === "1";
  const deadline = Date.now() + MAX_WAIT_MS;
  try {
    for (;;) {
      const state = await readRoom(id);
      if (!state) return json({ error: "Room not found" }, 404);
      if (state.v !== since) return json({ changed: true, state, now: Date.now() });
      if (!wait || Date.now() + CHECK_EVERY_MS >= deadline || req.signal.aborted) {
        return json({ changed: false, now: Date.now() });
      }
      await sleep(CHECK_EVERY_MS);
    }
  } catch (e) {
    return failure(e);
  }
}
