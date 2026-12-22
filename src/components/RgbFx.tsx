"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { Rgb } from "@/lib/types";

const COLORS = {
  rainbow: "#ff2d55,#ffcc00,#2fd16a,#00c8ff,#8b5cff,#ff2d55",
  sunset: "#ff2d55,#ff8a00,#ffcc00,#ff2d9b,#ff2d55",
  ocean: "#00e0ff,#3b6bff,#8b5cff,#2fd1a0,#00e0ff",
};
const DEFAULT: Rgb = { on: false, hue: "rainbow", bpm: 110, width: 8 };

/** Room-wide light show: button, settings, and the glow around the screen edge. */
export function RgbFx({ rgb = DEFAULT, playing, send }: { rgb?: Rgb; playing: boolean; send: Send }) {
  const [open, setOpen] = useState(false);
  const ring = `conic-gradient(from var(--rgb-a), ${COLORS[rgb.hue]})`;
  const set = (p: Partial<Rgb>) => void send({ type: "rgb", value: { ...rgb, ...p } });
  return (
    <>
      <motion.button type="button" className="rgb-btn" whileTap={{ scale: 0.88 }} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="rgb-ring" style={{ background: ring }} />
        <span className="rgb-face">RGB</span>
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div className="rgb-panel glass" initial={{ opacity: 0, y: -10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.95 }}>
            <button className="btn wide" onClick={() => set({ on: !rgb.on })}>{rgb.on ? "Turn lights off" : "Turn lights on for everyone"}</button>
            <label>Colours
              <select className="input" value={rgb.hue} onChange={(e) => set({ hue: e.target.value as Rgb["hue"] })}>
                <option value="rainbow">Rainbow</option><option value="sunset">Sunset</option><option value="ocean">Ocean</option>
              </select>
            </label>
            <label>Beat speed: {rgb.bpm} BPM
              <input type="range" min={60} max={180} step={5} value={rgb.bpm} onChange={(e) => set({ bpm: +e.target.value })} />
            </label>
            <label>Glow width
              <input type="range" min={3} max={24} value={rgb.width} onChange={(e) => set({ width: +e.target.value })} />
            </label>
          </motion.div>
        )}
      </AnimatePresence>
      {rgb.on && (
        <motion.div
          aria-hidden
          className="rgb-edge"
          style={{ background: ring, padding: rgb.width }}
          animate={{ opacity: playing ? [1, 0.45, 1] : 0.35 }}
          transition={playing ? { duration: 60 / rgb.bpm, repeat: Infinity } : { duration: 0.3 }}
        />
      )}
    </>
  );
}
