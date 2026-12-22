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
  /** ISO country code (from the edge), used for the flag avatar. */
  country?: string;
  /** Position on the spatial pad, 0..1 on both axes. */
  x: number;
  y: number;
}

export type Repeat = "off" | "all" | "one";
export type Perm = "everyone" | "admins";
export type SpatialMode = "rotate" | "static";

/**
 * Spatial audio: a virtual sound source moves around the pad and every device
 * plays louder or quieter depending on how close it sits to that source.
 */
export interface Spatial {
  on: boolean;
  mode: SpatialMode;
  /** Time for one full rotation. */
  periodMs: number;
  anchorMs: number;
  /** Source position when mode is "static". */
  sx: number;
  sy: number;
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
  /** Client ids allowed to control playback when `perm` is "admins". */
  admins: string[];
  perm: Perm;
  /** Room-wide volume, applied by devices that have "sync" switched on. */
  globalVolume: number;
  rgb?: Rgb;
  repeat: Repeat;
  shuffle: boolean;
  spatial: Spatial;
}

/** Actions the reducer understands (already validated by the API route). */
export type Action =
  | { type: "rgb"; value: Rgb }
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
  | { type: "ended"; qid: string; force?: boolean }
  | { type: "chat"; text: string }
  | { type: "perm"; value: Perm }
  | { type: "gvol"; value: number }
  | { type: "repeat"; mode: Repeat }
  | { type: "shuffle"; on: boolean }
  | { type: "admin"; target: string; on: boolean }
  | { type: "pos"; x: number; y: number }
  | { type: "spatial"; on?: boolean; mode?: SpatialMode; periodMs?: number; sx?: number; sy?: number };

export interface Rgb {
  on: boolean;
  hue: "rainbow" | "sunset" | "ocean";
  bpm: number;
  width: number;
}
