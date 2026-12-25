"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import { useThrottled } from "@/lib/useThrottled";
import type { Rgb, RgbMode } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { useMetroState } from "@/lib/metroStore";
import { disableMic, enableMic, getMic, getSens, setSens, useMicState } from "@/lib/audioBeat";

/** Live input level so you can see whether the mic hears the speakers at all. */
function MicMeter() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const m = getMic();
      if (ref.current) {
        ref.current.style.width = `${Math.round(Math.min(1, m.bass) * 100)}%`;
        ref.current.style.opacity = performance.now() - m.beatAt < 120 ? "1" : "0.55";
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="mic-meter" aria-label="Microphone level">
      <i ref={ref} />
    </div>
  );
}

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
  { id: "glow" as RgbMode, label: "Glow" },
  { id: "bars" as RgbMode, label: "Bars" },
  { id: "aurora" as RgbMode, label: "Aurora" },
];

const PALETTES: { name: string; colors: string[] }[] = [
  { name: "Rainbow", colors: ["#ff2a2a", "#ffb02a", "#2aff6a", "#2af0ff", "#2a5cff", "#b02aff"] },
  { name: "Neon", colors: ["#ff2ad4", "#2af0ff", "#7a2aff"] },
  { name: "Fire", colors: ["#ff2a2a", "#ff8a1f", "#ffd42a"] },
  { name: "Ocean", colors: ["#2a5cff", "#2af0ff", "#2affb0"] },
  { name: "Mint", colors: ["#2aff9a"] },
  { name: "White", colors: ["#ffffff"] },
];

const PRESETS: { name: string; patch: Partial<Rgb> & { mode: RgbMode }; dot: string }[] = [
  { name: "Neon", patch: { mode: "rainbow", speed: 5, brightness: 90, width: 8, glow: 26, colors: PALETTES[0].colors }, dot: "linear-gradient(135deg,#ff2a2a,#2aff6a,#2a5cff)" },
  { name: "Club", patch: { mode: "bars", bpm: 128, brightness: 100, width: 10, glow: 30, colors: PALETTES[1].colors, beatDepth: 90 }, dot: "linear-gradient(135deg,#ff2ad4,#2af0ff)" },
  { name: "Stage", patch: { mode: "glow", bpm: 120, brightness: 100, width: 6, glow: 40, colors: ["#ffffff"], beatDepth: 90, beatDecay: 6 }, dot: "#ffffff" },
  { name: "Sunset", patch: { mode: "aurora", speed: 3, brightness: 85, width: 9, glow: 30, colors: PALETTES[2].colors }, dot: "linear-gradient(135deg,#ff2a2a,#ffd42a)" },
  { name: "Mint", patch: { mode: "chase", speed: 6, brightness: 90, width: 6, glow: 18, colors: PALETTES[4].colors }, dot: "#2aff9a" },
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
  const mic = useMicState();
  const sens = getSens();
  const colorsRef = useRef(rgb.colors);
  colorsRef.current = rgb.colors;
  const pushColor = useThrottled((i: number, v: string) => {
    const next = colorsRef.current.slice();
    next[i] = v;
    colorsRef.current = next;
    set({ colors: next });
  }, 100);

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

        <div className="mode-grid" role="radiogroup" aria-label="Lighting mode">
          {MODES.map((m) => (
            <motion.button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={rgb.mode === m.id}
              className={`mode-btn ${rgb.mode === m.id ? "on" : ""}`}
              disabled={lock}
              whileTap={{ scale: 0.92 }}
              onClick={() => set({ mode: m.id })}
            >
              {m.label}
            </motion.button>
          ))}
        </div>

        <div className="rgb-row">
          <span>Only left &amp; right edges (no top/bottom)</span>
          <Switch on={rgb.sidesOnly} disabled={lock} label="Only side edges" onClick={() => set({ sidesOnly: !rgb.sidesOnly })} />
        </div>

        <div className="rgb-row">
          <span>Colours</span>
          <span className="hint">tap a colour to change it</span>
        </div>
        <div className="swatches">
          {rgb.colors.map((c, i) => (
            <span key={i} className="swatch" style={{ background: c }}>
              <input
                type="color"
                defaultValue={c}
                disabled={lock}
                aria-label={`Colour ${i + 1}`}
                onInput={(e) => pushColor(i, (e.target as HTMLInputElement).value)}
              />
              {rgb.colors.length > 1 && !lock && (
                <button type="button" className="sw-x" aria-label="Remove colour" onClick={() => set({ colors: rgb.colors.filter((_, k) => k !== i) })}>
                  ×
                </button>
              )}
            </span>
          ))}
          {rgb.colors.length < 6 && (
            <button type="button" className="swatch-add" disabled={lock} aria-label="Add colour" onClick={() => set({ colors: [...rgb.colors, "#ffffff"] })}>
              +
            </button>
          )}
        </div>
        <div className="presets">
          {PALETTES.map((p) => (
            <motion.button key={p.name} type="button" className="preset" disabled={lock} whileTap={{ scale: 0.92 }} onClick={() => set({ colors: p.colors })}>
              <i style={{ background: p.colors.length > 1 ? `linear-gradient(135deg,${p.colors.join(",")})` : p.colors[0] }} />
              {p.name}
            </motion.button>
          ))}
        </div>

        {(rgb.mode === "rainbow" || rgb.mode === "chase" || rgb.mode === "aurora" || rgb.mode === "bars" || rgb.mode === "glow") && (
          <>
            <Slider label="Speed" value={rgb.speed} min={1} max={10} disabled={lock} onChange={(v) => set({ speed: v })} />
            <div className="rgb-row">
              <span>Reverse direction</span>
              <Switch on={rgb.reverse} disabled={lock} label="Reverse direction" onClick={() => set({ reverse: !rgb.reverse })} />
            </div>
          </>
        )}
        <Slider label="Brightness" value={rgb.brightness} min={10} max={100} unit="%" disabled={lock} onChange={(v) => set({ brightness: v })} />
        <Slider label="Edge thickness" value={rgb.width} min={2} max={30} unit="px" disabled={lock} onChange={(v) => set({ width: v })} />
        <Slider label="Glow" value={rgb.glow} min={0} max={60} unit="px" disabled={lock} onChange={(v) => set({ glow: v })} />

        <div className="rgb-sep" />
        <div className="rgb-row">
          <span>Pulse to the beat</span>
          <Switch on={rgb.beat || ["pulse", "glow", "bars"].includes(rgb.mode)} disabled={lock || ["pulse", "glow", "bars"].includes(rgb.mode)} label="Pulse to the beat" onClick={() => set({ beat: !rgb.beat })} />
        </div>
        {(rgb.beat || ["pulse", "glow", "bars"].includes(rgb.mode)) && (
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
            Beat from microphone
            {mic.on ? <em className="live"> · listening</em> : ""}
          </span>
          <Switch on={mic.on} label="Beat from microphone" onClick={() => (mic.on ? disableMic() : void enableMic())} />
        </div>
        {mic.on && <MicMeter />}
        {mic.on && <Slider label="Mic sensitivity" value={sens} min={1} max={10} onChange={(v) => setSens(v)} />}
        <p className="hint">
          {mic.error || "This device only: listens through the mic to the real music, so the lights hit on the actual beats (and Bars follow the spectrum). Works best with speakers, not headphones. Audio is never recorded or sent."}
        </p>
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

