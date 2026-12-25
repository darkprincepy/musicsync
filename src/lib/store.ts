import { randomInt } from "node:crypto";
import { Redis } from "@upstash/redis";
import { newRoom, normalizeRoom, type ReduceResult } from "./reducer";
import type { RoomState } from "./types";

// A room nobody has pinged for an hour is deleted (every open tab pings every 10s, which refreshes this).
const TTL_SECONDS = 60 * 60;

// Compare-and-set: only write if nobody changed the room since we read it.
const CAS_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
end
return 0
`;

let client: Redis | null = null;

export class ConfigError extends Error {}

function redis(): Redis {
  if (client) return client;
  // Vercel's Upstash integration injects either naming scheme.
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new ConfigError("Redis is not configured. Add the Upstash Redis integration in Vercel.");
  }
  // Keep raw strings so the CAS script can compare exact values.
  client = new Redis({ url, token, automaticDeserialization: false });
  return client;
}

const roomKey = (id: string) => `musicsync:room:${id}`;

export async function readRoom(id: string): Promise<RoomState | null> {
  const raw = await redis().get<string>(roomKey(id));
  return raw ? normalizeRoom(JSON.parse(raw) as RoomState, Date.now()) : null;
}

export async function createRoom(): Promise<RoomState> {
  const r = redis();
  for (let i = 0; i < 8; i++) {
    const id = String(randomInt(100000, 1000000));
    const state = newRoom(id, Date.now());
    const ok = await r.set(roomKey(id), JSON.stringify(state), { nx: true, ex: TTL_SECONDS });
    if (ok) return state;
  }
  throw new Error("Could not allocate a room code, try again");
}

/** Read-modify-write with optimistic locking. Returns null if the room does not exist. */
export async function mutateRoom(id: string, fn: (s: RoomState) => ReduceResult): Promise<RoomState | null> {
  const r = redis();
  for (let attempt = 0; attempt < 6; attempt++) {
    const raw = await r.get<string>(roomKey(id));
    if (!raw) return null;
    const result = fn(normalizeRoom(JSON.parse(raw) as RoomState, Date.now()));
    if (!result.write) return result.state;
    const ok = await r.eval(CAS_SCRIPT, [roomKey(id)], [raw, JSON.stringify(result.state), String(TTL_SECONDS)]);
    if (Number(ok) === 1) return result.state;
  }
  throw new Error("Room is busy, please try again");
}
