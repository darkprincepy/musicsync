export type Source = "youtube" | "spotify" | "local";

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
export type RgbMode = "rainbow" | "chase" | "pulse" | "solid" | "glow" | "bars" | "aurora";

/** Room-wide RGB edge lighting. Every device draws it from the same clock, so they stay in step. */
export interface Rgb {
  on: boolean;
  mode: RgbMode;
  /** 1..10: how fast the light moves (rainbow / chase). */
  speed: number;
  /** 10..100 */
  brightness: number;
  /** thickness of the lit edge in px, 2..30 */
  width: number;
  /** soft outer glow in px, 0..60 */
  glow: number;
  /** 0..360, colour for chase / pulse / solid */
  hue: number;
  /** 40..200, beat rate for pulse mode */
  bpm: number;
  /** 1..6 colours (#rrggbb) used by every mode */
  colors: string[];
  /** 0..100 colour saturation (legacy) */
  sat: number;
  /** spin the other way */
  reverse: boolean;
  /** light only the left and right edges (nothing along the top and bottom) */
  sidesOnly: boolean;
  /** pulse every mode to the beat */
  beat: boolean;
  /** 0..100 how deep the beat pulse dips/peaks */
  beatDepth: number;
  /** 1..10 how quickly each beat fades (higher = snappier) */
  beatDecay: number;
  /** when a device's metronome is on, pulse on its clicks (same BPM grid) */
  beatMetro: boolean;
  anchorMs: number;
}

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
  /** The creator. Always an admin; only they can hand out admin. Nobody inherits this when they leave. */
  owner: string;
  perm: Perm;
  /** Room-wide volume, applied by devices that have "sync" switched on. */
  globalVolume: number;
  repeat: Repeat;
  shuffle: boolean;
  spatial: Spatial;
  rgb: Rgb;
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
  | { type: "ended"; qid: string; force?: boolean }
  | { type: "chat"; text: string }
  | { type: "perm"; value: Perm }
  | { type: "gvol"; value: number }
  | { type: "repeat"; mode: Repeat }
  | { type: "shuffle"; on: boolean }
  | { type: "admin"; target: string; on: boolean }
  | { type: "pos"; x: number; y: number }
  | {
      type: "rgb";
      on?: boolean;
      mode?: RgbMode;
      speed?: number;
      brightness?: number;
      width?: number;
      glow?: number;
      hue?: number;
      bpm?: number;
      sat?: number;
      colors?: string[];
      reverse?: boolean;
      sidesOnly?: boolean;
      beat?: boolean;
      beatDepth?: number;
      beatDecay?: number;
      beatMetro?: boolean;
      reset?: boolean;
      align?: boolean;
    }
  | { type: "spatial"; on?: boolean; mode?: SpatialMode; periodMs?: number; sx?: number; sy?: number };
