"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import { useThrottled } from "@/lib/useThrottled";
import type { Rgb, RgbMode } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { useMetroState } from "@/lib/metroStore";

function Switch({ on, disabled, onClick, label }: { on: boolean; disabled?: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? "on" : ""}`} disabled={disabled} onClick={onClick}>
      <i />
    </button>
  );
}

/** Round button with a spinning RGB ring; click to switch the room's edge lighting on or off. */
export function RgbButton({ on, disabled, onClick }: { on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      className={`rgb-btn ${on ? "on" : ""}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      aria-label={on ? "Turn RGB lighting off" : "Turn RGB lighting on"}
      title={disabled ? "Only admins can change this" : on ? "RGB lighting on" : "RGB lighting off"}
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.06 }}
      transition={{ type: "spring", stiffness: 500, damping: 22 }}
    >
      <motion.i
        className="rgb-ring"
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, ease: "linear", duration: on ? 2.6 : 9 }}
      />
      <motion.i
        className="rgb-ring blur"
        animate={{ rotate: 360, opacity: on ? 0.95 : 0.15 }}
        transition={{ rotate: { repeat: Infinity, ease: "linear", duration: on ? 2.6 : 9 }, opacity: { duration: 0.4 } }}
      />
      <span className="rgb-core">RGB</span>
    </motion.button>
  );
}

const MODES = [
  { id: "rainbow" as RgbMode, label: "Rainbow" },
  { id: "chase" as RgbMode, label: "Chase" },
  { id: "pulse" as RgbMode, label: "Pulse" },
  { id: "solid" as RgbMode, label: "Solid" },
];

const PRESETS: { name: string; patch: Partial<Rgb> & { mode: RgbMode }; dot: string }[] = [
  { name: "Neon", patch: { mode: "rainbow", speed: 5, brightness: 90, width: 8, glow: 26 }, dot: "linear-gradient(135deg,#ff2a2a,#2aff6a,#2a5cff)" },
  { name: "Club", patch: { mode: "pulse", bpm: 128, hue: 300, brightness: 100, width: 12, glow: 40 }, dot: "hsl(300 100% 58%)" },
  { name: "Ocean", patch: { mode: "chase", speed: 3, hue: 195, brightness: 90, width: 7, glow: 22 }, dot: "hsl(195 100% 58%)" },
  { name: "Sunset", patch: { mode: "solid", hue: 18, brightness: 80, width: 9, glow: 30 }, dot: "hsl(18 100% 58%)" },
  { name: "Mint", patch: { mode: "chase", speed: 6, hue: 150, brightness: 90, width: 6, glow: 18 }, dot: "hsl(150 100% 58%)" },
];

function Slider({
  label,
  value,
  min,
  max,
  unit = "",
  disabled,
  hue,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  hue?: boolean;
  onChange: (v: number) => void;
}) {
  // Keep the thumb under the finger while dragging; send updates to the room a few times a second.
  const [local, setLocal] = useState<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const push = useThrottled(onChange, 120);
  const shown = local ?? value;
  useEffect(() => () => clearTimeout(settle.current), []);
  return (
    <label className="rgb-slider">
      <span className="rgb-slider-head">
        <span>{label}</span>
        <span className="mono">
          {shown}
          {unit}
        </span>
      </span>
      <input
        type="range"
        className={hue ? "hue" : ""}
        min={min}
        max={max}
        value={shown}
        disabled={disabled}
        onChange={(e) => {
          const v = Number(e.target.value);
          setLocal(v);
          push(v);
          clearTimeout(settle.current);
          settle.current = setTimeout(() => setLocal(null), 900);
        }}
        style={{ ["--pct" as string]: `${((shown - min) / (max - min)) * 100}%` }}
      />
    </label>
  );
}

interface PanelProps {
  rgb: Rgb;
  send: Send;
  canControl: boolean;
  showHere: boolean;
  setShowHere: (v: boolean) => void;
  onClose: () => void;
}

export function RgbPanel({ rgb, send, canControl, showHere, setShowHere, onClose }: PanelProps) {
  const taps = useRef<number[]>([]);
  const set = (patch: Partial<Omit<Rgb, "anchorMs">> & { align?: boolean }) => void send({ type: "rgb", ...patch });
  const metro = useMetroState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function tapTempo() {
    const now = performance.now();
    const t = taps.current;
    if (t.length && now - t[t.length - 1] > 2000) t.length = 0;
    t.push(now);
    if (t.length > 6) t.shift();
    if (t.length >= 3) {
      const avg = (t[t.length - 1] - t[0]) / (t.length - 1);
      set({ bpm: Math.round(Math.min(200, Math.max(40, 60000 / avg))) });
    }
  }

  const usesHue = rgb.mode !== "rainbow";
  const lock = !canControl;

  return (
    <>
      <motion.div
        className="pop-back"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.div
        className="rgb-panel"
        role="dialog"
        aria-label="RGB lighting settings"
        initial={{ opacity: 0, y: -14, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.97 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
      >
        <div className="rgb-panel-head">
          <span className="sec-title">
            <Icon name="sliders" size={16} />
            RGB lighting
          </span>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="rgb-row">
          <span>Lighting for everyone in the room</span>
          <button
            type="button"
            role="switch"
            aria-checked={rgb.on}
            className={`switch ${rgb.on ? "on" : ""}`}
            disabled={lock}
            onClick={() => set({ on: !rgb.on })}
          >
            <i />
          </button>
        </div>
        {lock && <p className="hint">Only admins can change the room's lighting. You can still hide it on this device.</p>}

        <div className="presets">
          {PRESETS.map((p) => (
            <motion.button
              key={p.name}
              type="button"
              className="preset"
              disabled={lock}
              whileTap={{ scale: 0.92 }}
              onClick={() => set({ ...p.patch, on: true })}
            >
              <i style={{ background: p.dot }} />
              {p.name}
            </motion.button>
          ))}
        </div>

        <GlassNav variant="seg" items={MODES} value={rgb.mode} onChange={(m) => set({ mode: m })} disabled={lock} label="Lighting mode" />

        {(rgb.mode === "rainbow" || rgb.mode === "chase") && (
          <>
            <Slider label="Speed" value={rgb.speed} min={1} max={10} disabled={lock} onChange={(v) => set({ speed: v })} />
            <div className="rgb-row">
              <span>Reverse direction</span>
              <Switch on={rgb.reverse} disabled={lock} label="Reverse direction" onClick={() => set({ reverse: !rgb.reverse })} />
            </div>
          </>
        )}

        {usesHue && <Slider label="Colour" value={rgb.hue} min={0} max={360} unit="°" hue disabled={lock} onChange={(v) => set({ hue: v })} />}
        <Slider label="Saturation" value={rgb.sat} min={0} max={100} unit="%" disabled={lock} onChange={(v) => set({ sat: v })} />
        <Slider label="Brightness" value={rgb.brightness} min={10} max={100} unit="%" disabled={lock} onChange={(v) => set({ brightness: v })} />
        <Slider label="Edge thickness" value={rgb.width} min={2} max={30} unit="px" disabled={lock} onChange={(v) => set({ width: v })} />
        <Slider label="Glow" value={rgb.glow} min={0} max={60} unit="px" disabled={lock} onChange={(v) => set({ glow: v })} />

        <div className="rgb-sep" />
        <div className="rgb-row">
          <span>Pulse to the beat</span>
          <Switch on={rgb.beat || rgb.mode === "pulse"} disabled={lock || rgb.mode === "pulse"} label="Pulse to the beat" onClick={() => set({ beat: !rgb.beat })} />
        </div>
        {(rgb.beat || rgb.mode === "pulse") && (
          <>
            <Slider label="Beat (BPM)" value={rgb.bpm} min={40} max={200} disabled={lock} onChange={(v) => set({ bpm: v })} />
            <div className="rgb-actions">
              <button type="button" className="chip" disabled={lock} onClick={tapTempo}>
                Tap tempo
              </button>
              <button type="button" className="chip" disabled={lock} onClick={() => set({ align: true })} title="Restart the beat now, on every device">
                Align beat
              </button>
              <span className="hint">Tap along with the song, then press Align on the first beat.</span>
            </div>
            <Slider label="Beat depth" value={rgb.beatDepth} min={0} max={100} unit="%" disabled={lock} onChange={(v) => set({ beatDepth: v })} />
            <Slider label="Beat snap" value={rgb.beatDecay} min={1} max={10} disabled={lock} onChange={(v) => set({ beatDecay: v })} />
          </>
        )}
        <div className="rgb-row">
          <span>
            Pulse on metronome
            {metro.on ? <em className="live"> · following {metro.bpm} bpm</em> : ""}
          </span>
          <Switch on={rgb.beatMetro} disabled={lock} label="Pulse on metronome" onClick={() => set({ beatMetro: !rgb.beatMetro })} />
        </div>
        <p className="hint">Turn on the metronome in Session; the lights then flash exactly on each click (the click sound is unchanged).</p>
        <div className="rgb-sep" />
        <div className="rgb-row">
          <span>Show on this device</span>
          <button
            type="button"
            role="switch"
            aria-checked={showHere}
            className={`switch ${showHere ? "on" : ""}`}
            onClick={() => setShowHere(!showHere)}
          >
            <i />
          </button>
        </div>
        <motion.button
          type="button"
          className="chip reset-btn"
          disabled={lock}
          whileTap={{ scale: 0.95 }}
          onClick={() => {
            set({ reset: true });
            setShowHere(true);
          }}
        >
          <Icon name="x" size={14} /> Reset everything to default
        </motion.button>
      </motion.div>
    </>
  );
}

