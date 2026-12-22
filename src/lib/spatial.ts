import type { RoomState } from "./types";

/** Radius of the source's orbit around the middle of the pad. */
export const ORBIT_RADIUS = 0.36;

/** Where the virtual sound source is at server time `now`, in pad units (0..1). */
export function sourceAt(sp: RoomState["spatial"], now: number): { x: number; y: number } {
  if (sp.mode === "static") return { x: sp.sx, y: sp.sy };
  const phase = (((now - sp.anchorMs) % sp.periodMs) + sp.periodMs) % sp.periodMs;
  const a = (phase / sp.periodMs) * Math.PI * 2 - Math.PI / 2;
  return { x: 0.5 + ORBIT_RADIUS * Math.cos(a), y: 0.5 + ORBIT_RADIUS * Math.sin(a) };
}

/** Loudness (0..1) of a listener at (x, y) for a source at (sx, sy). */
export function gainAt(x: number, y: number, sx: number, sy: number): number {
  const d = Math.hypot(x - sx, y - sy);
  return Math.max(0.1, 1 / (1 + (d / 0.32) ** 2));
}
