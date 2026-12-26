import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { applyAction } from "@/lib/reducer";
import { cleanName, CLIENT_ID, failure, json, ROOM_ID, YT_ID } from "@/lib/http";
import { mutateRoom } from "@/lib/store";
import type { Action, Track } from "@/lib/types";
import { resolveYouTube } from "@/lib/youtube";

export const dynamic = "force-dynamic";

const shortId = () => randomUUID().slice(0, 8);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

async function buildTrack(item: any, addedBy: string): Promise<Track | null> {
  if (!item || typeof item !== "object") return null;
  const source = item.source === "spotify" ? "spotify" : item.source === "youtube" ? "youtube" : item.source === "local" ? "local" : null;
  if (!source) return null;

  if (source === "local") {
    // A file on each listener's own device; the id is "name|size", used to match the same file everywhere.
    const key = str(item.id, 160);
    const title = str(item.title, 200);
    const durationMs = Math.min(Math.max(Number(item.durationMs) || 0, 0), 6 * 60 * 60 * 1000);
    if (!key || !title || !durationMs) return null;
    return { qid: shortId(), ytId: key, title, artist: str(item.artist, 200) || "Local file", durationMs, thumb: "", source, addedBy };
  }

  const title = str(item.title, 200);
  const artist = str(item.artist, 200);
  const durationMs = Math.min(Math.max(Number(item.durationMs) || 0, 0), 3 * 60 * 60 * 1000);
  const thumb = typeof item.thumb === "string" && item.thumb.startsWith("https://") ? item.thumb.slice(0, 300) : "";
  if (!title) return null;

  const ytId = source === "youtube" ? str(item.id, 11) : await resolveYouTube(artist, title, durationMs);
  if (!YT_ID.test(ytId)) return null;

  return { qid: shortId(), ytId, title, artist, durationMs, thumb, source, addedBy };
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ROOM_ID.test(id)) return json({ error: "Bad room code" }, 400);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }

  const clientId = typeof body.clientId === "string" ? body.clientId : "";
  if (!CLIENT_ID.test(clientId)) return json({ error: "Bad client id" }, 400);
  const name = cleanName(body.name);

  try {
    let action: Action;
    switch (body.type) {
      case "join":
      case "ping":
      case "play":
      case "pause":
      case "next":
      case "prev":
        action = { type: body.type };
        break;
      case "remove":
        action = { type: "remove", qid: str(body.qid, 16) };
        break;
      case "ended":
        action = { type: "ended", qid: str(body.qid, 16), force: body.force === true };
        break;
      case "perm":
        action = { type: "perm", value: body.value === "admins" ? "admins" : "everyone" };
        break;
      case "gvol":
        action = { type: "gvol", value: Number(body.value) };
        break;
      case "repeat":
        action = { type: "repeat", mode: body.mode === "all" ? "all" : body.mode === "one" ? "one" : "off" };
        break;
      case "shuffle":
        action = { type: "shuffle", on: body.on === true };
        break;
      case "admin":
        action = { type: "admin", target: str(body.target, 64), on: body.on === true };
        break;
      case "pos":
        action = { type: "pos", x: Number(body.x), y: Number(body.y) };
        break;
      case "rgb": {
        const n = (v: unknown) => (v === undefined ? undefined : Number(v));
        const modes = ["rainbow", "chase", "pulse", "solid", "glow", "bars", "aurora"];
        action = {
          type: "rgb",
          on: typeof body.on === "boolean" ? body.on : undefined,
          mode: modes.includes(body.mode) ? body.mode : undefined,
          speed: n(body.speed),
          brightness: n(body.brightness),
          width: n(body.width),
          glow: n(body.glow),
          hue: n(body.hue),
          bpm: n(body.bpm),
          sat: n(body.sat),
          colors: Array.isArray(body.colors) ? body.colors.map(String) : undefined,
          beatDepth: n(body.beatDepth),
          beatDecay: n(body.beatDecay),
          sidesOnly: typeof body.sidesOnly === "boolean" ? body.sidesOnly : undefined,
          reverse: typeof body.reverse === "boolean" ? body.reverse : undefined,
          beat: typeof body.beat === "boolean" ? body.beat : undefined,
          beatMetro: typeof body.beatMetro === "boolean" ? body.beatMetro : undefined,
          align: body.align === true ? true : undefined,
          reset: body.reset === true ? true : undefined,
        };
        break;
      }
      case "spatial":
        action = {
          type: "spatial",
          on: typeof body.on === "boolean" ? body.on : undefined,
          mode: body.mode === "static" ? "static" : body.mode === "rotate" ? "rotate" : undefined,
          periodMs: body.periodMs === undefined ? undefined : Number(body.periodMs),
          sx: body.sx === undefined ? undefined : Number(body.sx),
          sy: body.sy === undefined ? undefined : Number(body.sy),
        };
        break;
      case "select":
        action = { type: "select", index: Number(body.index) };
        break;
      case "seek":
        action = { type: "seek", positionMs: Number(body.positionMs) || 0 };
        break;
      case "chat":
        action = { type: "chat", text: str(body.text, 500) };
        break;
      case "add": {
        const track = await buildTrack(body.item, name);
        if (!track) return json({ error: "Could not use that track" }, 400);
        action = { type: "add", track };
        break;
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }

    // Vercel adds the visitor's country at the edge; used for the flag next to their name.
    const rawCountry = req.headers.get("x-vercel-ip-country") ?? "";
    const country = /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : undefined;
    const state = await mutateRoom(id, (s) => applyAction(s, clientId, name, action, Date.now(), shortId, country));
    if (!state) return json({ error: "Room not found" }, 404);
    return json({ state, now: Date.now() });
  } catch (e) {
    return failure(e);
  }
}
