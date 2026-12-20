import type { Action, Playback, RoomState } from "./types";

/** How far in the future a play command is anchored so every device can catch it. */
export const LEAD_MS = 2500;
export const MEMBER_TTL_MS = 45_000;
export const MAX_QUEUE = 100;
export const MAX_CHAT = 50;

export interface ReduceResult {
  state: RoomState;
  /** true when the state must be persisted (even if `v` did not change, e.g. presence) */
  write: boolean;
}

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
  };
}

/** Where playback should be at server time `now`. */
export function positionAt(pb: Playback, now: number): number {
  return pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs;
}

function startTrack(s: RoomState, index: number, now: number): void {
  s.index = index;
  s.playback = { playing: true, positionMs: 0, anchorMs: now + LEAD_MS };
}

function stopAtStart(s: RoomState, now: number): void {
  s.playback = { playing: false, positionMs: 0, anchorMs: now };
}

function advance(s: RoomState, now: number): boolean {
  if (s.index < 0) return false;
  if (s.index + 1 < s.queue.length) startTrack(s, s.index + 1, now);
  else stopAtStart(s, now);
  return true;
}

/** Applies one action. Pure: returns a new state, never mutates `prev`. */
export function reduce(
  prev: RoomState,
  clientId: string,
  action: Action,
  now: number,
  newId: () => string,
  name = "guest",
): ReduceResult {
  const s: RoomState = structuredClone(prev);
  let bump = false;
  let write = false;

  for (const [id, m] of Object.entries(s.members)) {
    if (id !== clientId && now - m.seen > MEMBER_TTL_MS) {
      delete s.members[id];
      bump = true;
    }
  }

  switch (action.type) {
    case "join":
    case "ping": {
      const existing = s.members[clientId];
      s.members[clientId] = { name, seen: now };
      if (!existing || existing.name !== name) bump = true;
      else write = true;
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
      if (advance(s, now)) bump = true;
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
      // current track advances the queue, later ones see a different track and no-op.
      const cur = s.queue[s.index];
      if (!cur || cur.qid !== action.qid) break;
      if (advance(s, now)) bump = true;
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
  }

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
): ReduceResult {
  const presence = reduce(prev, clientId, { type: "ping" }, now, newId, name);
  if (action.type === "join" || action.type === "ping") {
    return reduce(prev, clientId, action, now, newId, name);
  }
  const result = reduce(presence.state, clientId, action, now, newId, name);
  return { state: result.state, write: presence.write || result.write };
}
