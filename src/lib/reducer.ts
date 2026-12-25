import type { Action, Playback, Rgb, RoomState, Spatial } from "./types";

/**
 * How far in the future a play command is anchored so every device can catch it.
 * Devices hear about a change within ~0.3s (long-poll) plus half their round trip, so 1s is enough.
 */
export const LEAD_MS = 1000;
export const MEMBER_TTL_MS = 45_000;
export const MAX_QUEUE = 100;
export const MAX_CHAT = 50;
export const MAX_ADMINS = 20;

export interface ReduceResult {
  state: RoomState;
  /** true when the state must be persisted (even if `v` did not change, e.g. presence) */
  write: boolean;
}

const defaultSpatial = (now: number): Spatial => ({
  on: false,
  mode: "rotate",
  periodMs: 12_000,
  anchorMs: now,
  sx: 0.5,
  sy: 0.2,
});

const defaultRgb = (now: number): Rgb => ({
  on: false,
  mode: "rainbow",
  speed: 4,
  brightness: 85,
  width: 8,
  glow: 24,
  hue: 280,
  bpm: 100,
  sat: 100,
  colors: ["#ff2a2a", "#ffb02a", "#2aff6a", "#2af0ff", "#2a5cff", "#b02aff"],
  reverse: false,
  sidesOnly: false,
  beat: false,
  beatDepth: 70,
  beatDecay: 5,
  beatMetro: true,
  anchorMs: now,
});

export function newRoom(id: string, now: number): RoomState {
  return {
    id,
    v: 1,
    createdAt: now,
    members: {},
    queue: [],
    index: -1,
    playback: { playing: false, positionMs: 0, anchorMs: now },
    chat: [],
    admins: [],
    owner: "",
    perm: "admins",
    globalVolume: 100,
    repeat: "off",
    shuffle: false,
    spatial: defaultSpatial(now),
    rgb: defaultRgb(now),
  };
}

/** Rooms saved by an older version lack the newer fields; fill them in. */
export function normalizeRoom(s: RoomState, now: number): RoomState {
  s.admins ??= [];
  s.owner ??= s.admins[0] ?? "";
  s.perm ??= "everyone";
  s.globalVolume ??= 100;
  s.repeat ??= "off";
  s.shuffle ??= false;
  s.spatial ??= defaultSpatial(now);
  s.rgb = { ...defaultRgb(now), ...(s.rgb ?? {}) };
  for (const m of Object.values(s.members)) {
    m.x ??= 0.5;
    m.y ??= 0.5;
  }
  return s;
}

/** Where playback should be at server time `now`. */
export function positionAt(pb: Playback, now: number): number {
  return pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (n: unknown, fallback: number) => (typeof n === "number" && Number.isFinite(n) ? n : fallback);

function startTrack(s: RoomState, index: number, now: number): void {
  s.index = index;
  s.playback = { playing: true, positionMs: 0, anchorMs: now + LEAD_MS };
}

function stopAtStart(s: RoomState, now: number): void {
  s.playback = { playing: false, positionMs: 0, anchorMs: now };
}

/** Cheap deterministic "random" so the reducer stays pure. */
function pick(now: number, n: number): number {
  const h = Math.imul(now % 2_147_483_647, 1_103_515_245) + 12_345;
  return (h >>> 0) % n;
}

type AdvanceMode = "auto" | "manual" | "force";

function advance(s: RoomState, now: number, mode: AdvanceMode): boolean {
  if (s.index < 0) return false;
  const n = s.queue.length;
  if (s.repeat === "one" && mode === "auto") {
    startTrack(s, s.index, now);
    return true;
  }
  if (s.shuffle && n > 1) {
    const r = pick(now, n - 1);
    startTrack(s, r >= s.index ? r + 1 : r, now);
    return true;
  }
  if (s.index + 1 < n) startTrack(s, s.index + 1, now);
  else if (s.repeat !== "off" && n > 0 && !(mode === "force" && n === 1)) startTrack(s, 0, now);
  else stopAtStart(s, now);
  return true;
}

/** Owner, or someone the owner promoted. */
export const isAdminOf = (s: Pick<RoomState, "owner" | "admins">, id: string) => (!!s.owner && s.owner === id) || s.admins.includes(id);

/** Spread new listeners around the pad so spatial audio does something right away. */
function spawn(count: number): { x: number; y: number } {
  const a = count * 2.399963; // golden angle
  return { x: 0.5 + 0.3 * Math.cos(a), y: 0.5 + 0.3 * Math.sin(a) };
}

const CONTROL_ACTIONS = new Set([
  "play",
  "pause",
  "next",
  "prev",
  "seek",
  "select",
  "remove",
  "repeat",
  "shuffle",
  "gvol",
  "spatial",
  "rgb",
]);

/** Applies one action. Pure: returns a new state, never mutates `prev`. */
export function reduce(
  prev: RoomState,
  clientId: string,
  action: Action,
  now: number,
  newId: () => string,
  name = "guest",
  country?: string,
): ReduceResult {
  const s: RoomState = structuredClone(prev);
  normalizeRoom(s, now);
  let bump = false;
  let write = false;

  for (const [id, m] of Object.entries(s.members)) {
    if (id !== clientId && now - m.seen > MEMBER_TTL_MS) {
      delete s.members[id];
      bump = true;
    }
  }

  const isAdmin = isAdminOf(s, clientId);
  const canControl = s.perm === "everyone" || isAdmin;

  if (CONTROL_ACTIONS.has(action.type) && !canControl) {
    // Not allowed right now: ignore (the UI greys these controls out).
    return finish(s, prev, clientId, now, bump, write);
  }

  switch (action.type) {
    case "join":
    case "ping": {
      const existing = s.members[clientId];
      if (!existing) {
        s.members[clientId] = { name, seen: now, country, ...spawn(Object.keys(s.members).length) };
        bump = true;
      } else {
        const changed = existing.name !== name || (country && existing.country !== country);
        existing.name = name;
        if (country) existing.country = country;
        if (changed) bump = true;
        else write = true;
      }
      // The first person in an ownerless room owns it. Nobody else ever inherits it: when the owner
      // leaves, admin is not passed on, and the owner gets it back by returning (same device id).
      if (!s.owner) {
        s.owner = clientId;
        s.admins = s.admins.filter((id) => id !== clientId);
        bump = true;
      }
      break;
    }

    case "add": {
      if (s.queue.length >= MAX_QUEUE) break;
      s.queue.push(action.track);
      bump = true;
      if (s.index === -1) startTrack(s, s.queue.length - 1, now);
      break;
    }

    case "remove": {
      const i = s.queue.findIndex((t) => t.qid === action.qid);
      if (i < 0) break;
      s.queue.splice(i, 1);
      bump = true;
      if (i < s.index) {
        s.index -= 1;
      } else if (i === s.index) {
        if (s.queue.length === 0) {
          s.index = -1;
          stopAtStart(s, now);
        } else {
          const wasPlaying = s.playback.playing;
          s.index = Math.min(i, s.queue.length - 1);
          if (wasPlaying) startTrack(s, s.index, now);
          else stopAtStart(s, now);
        }
      }
      break;
    }

    case "select": {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= s.queue.length) break;
      startTrack(s, action.index, now);
      bump = true;
      break;
    }

    case "play": {
      if (s.queue.length === 0 || s.playback.playing) break;
      if (s.index < 0) s.index = 0;
      s.playback = { playing: true, positionMs: s.playback.positionMs, anchorMs: now + LEAD_MS };
      bump = true;
      break;
    }

    case "pause": {
      if (!s.playback.playing) break;
      s.playback = { playing: false, positionMs: positionAt(s.playback, now), anchorMs: now };
      bump = true;
      break;
    }

    case "seek": {
      if (s.index < 0) break;
      const dur = s.queue[s.index]?.durationMs ?? 0;
      let pos = Math.max(0, Math.floor(action.positionMs));
      if (dur > 0) pos = Math.min(pos, dur);
      const playing = s.playback.playing;
      s.playback = { playing, positionMs: pos, anchorMs: playing ? now + LEAD_MS : now };
      bump = true;
      break;
    }

    case "next": {
      if (advance(s, now, "manual")) bump = true;
      break;
    }

    case "prev": {
      if (s.index < 0) break;
      if (positionAt(s.playback, now) > 3000 || s.index === 0) {
        const playing = s.playback.playing;
        s.playback = { playing, positionMs: 0, anchorMs: playing ? now + LEAD_MS : now };
      } else {
        startTrack(s, s.index - 1, now);
      }
      bump = true;
      break;
    }

    case "ended": {
      // Every device reports the end of a track; only the first report for the
      // current track advances the queue. Later reports are ignored because the
      // queue moved on, or (repeat one) because the restarted track has not
      // played for 3s yet. `force` is used by a device whose video cannot play.
      const cur = s.queue[s.index];
      if (!cur || cur.qid !== action.qid) break;
      if (!s.playback.playing) break;
      if (!action.force && (now < s.playback.anchorMs || positionAt(s.playback, now) < 3000)) break;
      if (advance(s, now, action.force ? "force" : "auto")) bump = true;
      break;
    }

    case "chat": {
      const text = action.text.trim().slice(0, 500);
      if (!text) break;
      s.chat.push({ id: newId(), clientId, name: s.members[clientId]?.name ?? name, text, ts: now });
      if (s.chat.length > MAX_CHAT) s.chat.splice(0, s.chat.length - MAX_CHAT);
      bump = true;
      break;
    }

    case "perm": {
      if (!isAdmin || (action.value !== "everyone" && action.value !== "admins")) break;
      if (s.perm !== action.value) {
        s.perm = action.value;
        bump = true;
      }
      break;
    }

    case "admin": {
      if (s.owner !== clientId || action.target === s.owner || !(action.target in s.members)) break;
      if (action.on && !s.admins.includes(action.target)) {
        s.admins = [...s.admins, action.target].slice(-MAX_ADMINS);
        bump = true;
      } else if (!action.on && s.admins.includes(action.target)) {
        const rest = s.admins.filter((id) => id !== action.target);
        s.admins = rest;
        bump = true;
      }
      break;
    }

    case "gvol": {
      const v = Math.round(clamp(num(action.value, 100), 0, 100));
      if (v !== s.globalVolume) {
        s.globalVolume = v;
        bump = true;
      }
      break;
    }

    case "repeat": {
      if (!["off", "all", "one"].includes(action.mode) || s.repeat === action.mode) break;
      s.repeat = action.mode;
      bump = true;
      break;
    }

    case "shuffle": {
      const on = action.on === true;
      if (s.shuffle !== on) {
        s.shuffle = on;
        bump = true;
      }
      break;
    }

    case "pos": {
      const m = s.members[clientId];
      if (!m) break;
      m.x = clamp(num(action.x, 0.5), 0, 1);
      m.y = clamp(num(action.y, 0.5), 0, 1);
      bump = true;
      break;
    }

    case "rgb": {
      if (action.reset) {
        s.rgb = { ...defaultRgb(now), on: s.rgb.on };
        bump = true;
        break;
      }
      const r = s.rgb;
      if (Array.isArray(action.colors)) {
        const ok = action.colors.filter((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6);
        if (ok.length) r.colors = ok.map((c) => c.toLowerCase());
      }
      for (const k of ["reverse", "beat", "beatMetro", "sidesOnly"] as const) {
        if (typeof action[k] === "boolean") r[k] = action[k]!;
      }
      if (typeof action.on === "boolean") r.on = action.on;
      if (["rainbow", "chase", "pulse", "solid", "glow", "bars", "aurora"].includes(action.mode as string)) r.mode = action.mode!;
      const setNum = (key: "speed" | "brightness" | "width" | "glow" | "hue" | "bpm" | "sat" | "beatDepth" | "beatDecay", lo: number, hi: number) => {
        const v = action[key];
        if (v !== undefined) r[key] = Math.round(clamp(num(v, r[key]), lo, hi));
      };
      setNum("speed", 1, 10);
      setNum("brightness", 10, 100);
      setNum("width", 2, 30);
      setNum("glow", 0, 60);
      setNum("hue", 0, 360);
      setNum("bpm", 40, 200);
      setNum("sat", 0, 100);
      setNum("beatDepth", 0, 100);
      setNum("beatDecay", 1, 10);
      if (action.on !== undefined || action.mode !== undefined || action.align) r.anchorMs = now;
      bump = true;
      break;
    }

    case "spatial": {
      const sp = s.spatial;
      if (typeof action.on === "boolean" && action.on !== sp.on) {
        sp.on = action.on;
        sp.anchorMs = now;
      }
      if (action.mode === "rotate" || action.mode === "static") sp.mode = action.mode;
      if (action.periodMs !== undefined) {
        sp.periodMs = Math.round(clamp(num(action.periodMs, sp.periodMs), 3000, 60_000));
        sp.anchorMs = now;
      }
      if (action.sx !== undefined) sp.sx = clamp(num(action.sx, sp.sx), 0, 1);
      if (action.sy !== undefined) sp.sy = clamp(num(action.sy, sp.sy), 0, 1);
      bump = true;
      break;
    }
  }

  return finish(s, prev, clientId, now, bump, write);
}

function finish(
  s: RoomState,
  prev: RoomState,
  clientId: string,
  now: number,
  bump: boolean,
  write: boolean,
): ReduceResult {
  if (s.members[clientId]) {
    s.members[clientId].seen = now;
    write = true;
  }
  if (bump) {
    s.v += 1;
    write = true;
  }
  return write ? { state: s, write: true } : { state: prev, write: false };
}

/** Marks the sender as present, then applies their action. */
export function applyAction(
  prev: RoomState,
  clientId: string,
  name: string,
  action: Action,
  now: number,
  newId: () => string,
  country?: string,
): ReduceResult {
  const presence = reduce(prev, clientId, { type: "ping" }, now, newId, name, country);
  if (action.type === "join" || action.type === "ping") {
    return reduce(prev, clientId, action, now, newId, name, country);
  }
  const result = reduce(presence.state, clientId, action, now, newId, name, country);
  return { state: result.state, write: presence.write || result.write };
}
