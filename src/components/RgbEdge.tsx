"use client";

import { motion, useAnimationFrame, useMotionValue } from "framer-motion";
import type { Rgb } from "@/lib/types";

const RAINBOW = "conic-gradient(from 0deg, #ff2a2a, #ffb02a, #f4ff2a, #2aff6a, #2af0ff, #2a5cff, #b02aff, #ff2aa8, #ff2a2a)";

function fill(rgb: Rgb): string {
  const c = `hsl(${rgb.hue} 100% 58%)`;
  switch (rgb.mode) {
    case "rainbow":
      return RAINBOW;
    case "chase":
      // A bright comet with a long fading tail.
      return `conic-gradient(from 0deg, transparent 0deg, transparent 150deg, hsl(${rgb.hue} 100% 58% / 0.15) 190deg, ${c} 345deg, #fff 359deg, transparent 360deg)`;
    default:
      return c;
  }
}

/**
 * Full-screen RGB lighting around the edge of the display. The animation is computed from the
 * shared room clock, so every device in the room lights up in step.
 */
export function RgbEdge({ rgb, serverNow }: { rgb: Rgb; serverNow: () => number }) {
  const angle = useMotionValue(0);
  const pulse = useMotionValue(1);

  useAnimationFrame(() => {
    const t = serverNow() - rgb.anchorMs;
    if (rgb.mode === "rainbow" || rgb.mode === "chase") {
      const degPerSec = rgb.speed * 30;
      angle.set((((t / 1000) * degPerSec) % 360 + 360) % 360);
      pulse.set(1);
    } else if (rgb.mode === "pulse") {
      const beat = 60_000 / rgb.bpm;
      const phase = (((t % beat) + beat) % beat) / beat;
      // Sharp hit on the beat, then a smooth fade, like a kick drum.
      pulse.set(0.12 + 0.88 * Math.pow(1 - phase, 2.4));
    } else {
      pulse.set(1);
    }
  });

  const spins = rgb.mode === "rainbow" || rgb.mode === "chase";
  const background = fill(rgb);
  const frameW = rgb.width;
  const glow = rgb.glow;

  const layer = (cls: string, style: React.CSSProperties) => (
    <div className={`rgb-edge ${cls}`} style={style}>
      {spins ? (
        <motion.div className="rgb-spin" style={{ background, rotate: angle }} />
      ) : (
        <motion.div className="rgb-flat" style={{ background, opacity: pulse }} />
      )}
    </div>
  );

  return (
    <motion.div
      className="rgb-root"
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: rgb.brightness / 100 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
    >
      {glow > 0 && (
        <div className="rgb-glow" style={{ filter: `blur(${Math.max(2, glow * 0.55)}px)` }}>
          {layer("", { padding: frameW + glow * 0.7 })}
        </div>
      )}
      {layer("crisp", { padding: frameW })}
    </motion.div>
  );
}
