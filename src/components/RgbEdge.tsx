"use client";

import { motion, useAnimationFrame, useMotionValue } from "framer-motion";
import { useRef } from "react";
import { useMetroState } from "@/lib/metroStore";
import type { Rgb } from "@/lib/types";

const sat = (rgb: Rgb) => Math.round(rgb.sat);

function rainbow(rgb: Rgb) {
  const l = 58;
  const s = sat(rgb);
  const stops = [0, 30, 60, 140, 185, 225, 275, 325, 360].map((h) => `hsl(${h} ${s}% ${l}%)`);
  return `conic-gradient(from 0deg, ${stops.join(", ")})`;
}

function fill(rgb: Rgb): string {
  const s = sat(rgb);
  const c = `hsl(${rgb.hue} ${s}% 58%)`;
  switch (rgb.mode) {
    case "rainbow":
      return rainbow(rgb);
    case "chase":
      // A bright comet with a long fading tail.
      return `conic-gradient(from 0deg, transparent 0deg, transparent 150deg, hsl(${rgb.hue} ${s}% 58% / 0.15) 190deg, ${c} 345deg, hsl(${rgb.hue} ${Math.min(s, 35)}% 96%) 359deg, transparent 360deg)`;
    default:
      return c;
  }
}

/**
 * Full-screen RGB lighting around the edge of the display. Everything is computed from the shared
 * room clock, so every device lights up in step. The clock is slewed (not jumped) when the
 * offset estimate changes, which keeps motion smooth.
 */
export function RgbEdge({ rgb, serverNow }: { rgb: Rgb; serverNow: () => number }) {
  const angle = useMotionValue(0);
  const level = useMotionValue(1); // 0..1 beat level, 1 on the beat
  const glowScale = useMotionValue(1);
  const crispOpacity = useMotionValue(1);
  const glowOpacity = useMotionValue(1);
  const metro = useMetroState();

  const offRef = useRef<number | null>(null);
  const cfg = useRef({ rgb, metro });
  cfg.current = { rgb, metro };

  useAnimationFrame(() => {
    const { rgb: r, metro: m } = cfg.current;
    // Slewed server clock: follow serverNow() smoothly instead of snapping.
    const target = serverNow() - performance.now();
    let off = offRef.current;
    if (off === null || Math.abs(target - off) > 400) off = target;
    else off += (target - off) * 0.04;
    offRef.current = off;
    const now = off + performance.now();

    const t = now - r.anchorMs;
    if (r.mode === "rainbow" || r.mode === "chase") {
      const dir = r.reverse ? -1 : 1;
      angle.set(((((t / 1000) * r.speed * 30 * dir) % 360) + 360) % 360);
    }

    // Beat: pulse mode always; other modes when "pulse to beat" is on; the metronome overrides the grid.
    const metroBeat = r.beatMetro && m.on;
    const beating = r.mode === "pulse" || r.beat || metroBeat;
    let lv = 1;
    if (beating) {
      const beatMs = 60_000 / (metroBeat ? m.bpm : r.bpm);
      const origin = metroBeat ? 0 : r.anchorMs; // metronome clicks sit on the absolute server-time grid
      const phase = ((((now - origin) % beatMs) + beatMs) % beatMs) / beatMs;
      const k = 1 + (r.beatDecay - 1) * 0.9; // 1..~9: fade shape
      lv = Math.pow(1 - phase, k);
      // Soften the first ~8ms of the hit so it doesn't pop.
      lv *= Math.min(1, phase * beatMs / 8 + 0.35);
    }
    level.set(lv);
    const depth = r.mode === "pulse" && !r.beat && !metroBeat ? 0.88 : r.beatDepth / 100;
    const base = 1 - depth;
    crispOpacity.set(base + depth * lv);
    glowOpacity.set(Math.max(0, base * 0.6 + (1 - base * 0.6) * lv));
    glowScale.set(beating ? 1 + 0.018 * depth * lv : 1);
  });

  const spins = rgb.mode === "rainbow" || rgb.mode === "chase";
  const background = fill(rgb);

  const layer = (cls: string, style: React.CSSProperties, op: typeof crispOpacity) => (
    <motion.div className={`rgb-edge ${cls}`} style={{ ...style, opacity: op }}>
      {spins ? <motion.div className="rgb-spin" style={{ background, rotate: angle }} /> : <div className="rgb-flat" style={{ background }} />}
    </motion.div>
  );

  return (
    <motion.div
      className="rgb-root"
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: rgb.brightness / 100 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6, ease: "easeInOut" }}
    >
      {rgb.glow > 0 && (
        <motion.div className="rgb-glow" style={{ filter: `blur(${Math.max(2, rgb.glow * 0.55)}px)`, scale: glowScale }}>
          {layer("", { padding: rgb.width + rgb.glow * 0.7 }, glowOpacity)}
        </motion.div>
      )}
      {layer("crisp", { padding: rgb.width }, crispOpacity)}
    </motion.div>
  );
}
