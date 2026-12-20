export type Source = "youtube" | "spotify";

/** A track sitting in a room's queue. Always playable through a YouTube video id. */
export interface Track {
  qid: string;
  ytId: string;
  title: string;
  artist: string;
  durationMs: number;
  thumb: string;
  source: Source;
  addedBy: string;
}

/** A search result shown in the UI before it is added to the queue. */
export interface SearchItem {
  id: string;
  source: Source;
  title: string;
  artist: string;
  durationMs: number;
  thumb: string;
}

export interface Member {
  name: string;
  seen: number;
}

export interface ChatMsg {
  id: string;
  clientId: string;
  name: string;
  text: string;
  ts: number;
}

/**
 * Playback is described as an anchor, not a running clock:
 * - paused:  the position is `positionMs`
 * - playing: the position is `positionMs + (serverNow - anchorMs)`
 * If `anchorMs` is in the future, playback is scheduled to begin then, which
 * gives every device time to receive the command before it takes effect.
 */
export interface Playback {
  playing: boolean;
  positionMs: number;
  anchorMs: number;
}

export interface RoomState {
  id: string;
  v: number;
  createdAt: number;
  members: Record<string, Member>;
  queue: Track[];
  index: number;
  playback: Playback;
  chat: ChatMsg[];
}

/** Actions the reducer understands (already validated by the API route). */
export type Action =
  | { type: "join" }
  | { type: "ping" }
  | { type: "add"; track: Track }
  | { type: "remove"; qid: string }
  | { type: "select"; index: number }
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; positionMs: number }
  | { type: "next" }
  | { type: "prev" }
  | { type: "ended"; qid: string }
  | { type: "chat"; text: string };
