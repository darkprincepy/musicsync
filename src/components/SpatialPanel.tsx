"use client";

import { useEffect, useRef, useState } from "react";
import { gainAt, sourceAt } from "@/lib/spatial";
import type { Send } from "@/lib/useRoom";
import type { RoomState, SpatialMode } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { countryFlag, Icon } from "./Icons";

interface Props {
  state: RoomState;
  clientId: string;
  serverNow: () => number;
  send: Send;
  canControl: boolean;
}

const MODES = [
  { id: "rotate" as SpatialMode, label: "Rotate" },
  { id: "static" as SpatialMode, label: "Static" },
];

/**
 * Spatial audio pad. A virtual source moves around (or sits where an admin puts
 * it) and each device plays louder the closer its dot is to the source.
 * Drag your own dot to choose where you "sit".
 */
export function SpatialPanel({ state, clientId, serverNow, send, canControl }: Props) {
  const sp = state.spatial;
  const padRef = useRef<HTMLDivElement>(null);
  const srcRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<"me" | "src" | null>(null);
  const [mine, setMine] = useState<{ x: number; y: number } | null>(null);
  const [gainPct, setGainPct] = useState(100);
  const lastSent = useRef(0);

  const me = state.members[clientId];
  const myPos = mine ?? (me ? { x: me.x, y: me.y } : { x: 0.5, y: 0.5 });
  const latest = useRef({ sp, myPos });
  latest.current = { sp, myPos };

  // Animate the source dot, and show the gain this device gets from it.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      const { sp: s, myPos: m } = latest.current;
      const src = sourceAt(s, serverNow());
      const el = srcRef.current;
      if (el) {
        el.style.left = `${src.x * 100}%`;
        el.style.top = `${src.y * 100}%`;
      }
      if (t - last > 120) {
        last = t;
        setGainPct(s.on ? Math.round(gainAt(m.x, m.y, src.x, src.y) * 100) : 100);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [serverNow]);

  function padPoint(e: React.PointerEvent): { x: number; y: number } {
    const r = padRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  }

  function startDrag(kind: "me" | "src") {
    return (e: React.PointerEvent) => {
      if (kind === "src" && !canControl) return;
      e.preventDefault();
      padRef.current?.setPointerCapture(e.pointerId);
      setDrag(kind);
    };
  }

  function onMove(e: React.PointerEvent) {
    if (!drag) return;
    const pt = padPoint(e);
    const now = Date.now();
    if (drag === "me") {
      setMine(pt);
      if (now - lastSent.current > 150) {
        lastSent.current = now;
        void send({ type: "pos", x: pt.x, y: pt.y });
      }
    } else if (now - lastSent.current > 120) {
      lastSent.current = now;
      void send({ type: "spatial", mode: "static", sx: pt.x, sy: pt.y });
    }
  }

  function onUp(e: React.PointerEvent) {
    if (!drag) return;
    const pt = padPoint(e);
    if (drag === "me") void send({ type: "pos", x: pt.x, y: pt.y }).then(() => setMine(null));
    else void send({ type: "spatial", mode: "static", sx: pt.x, sy: pt.y });
    setDrag(null);
  }

  const others = Object.entries(state.members).filter(([id]) => id !== clientId);

  return (
    <div className="panel spatial">
      <div className="sec-head">
        <span className="sec-title">
          <Icon name="spatial" size={16} />
          Spatial audio
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={sp.on}
          disabled={!canControl}
          className={`switch ${sp.on ? "on" : ""}`}
          onClick={() => void send({ type: "spatial", on: !sp.on })}
          title={canControl ? "Turn spatial audio on or off for the room" : "Only admins can change this"}
        >
          <i />
        </button>
      </div>
      <p className="hint">
        A sound source moves around the room. Every device gets louder as it gets close to the source and quieter as it
        moves away, so a group of phones turns into a surround system. Drag your dot to where your device sits.
      </p>

      <div
        ref={padRef}
        className={`pad ${sp.on ? "on" : ""} ${drag ? "dragging" : ""}`}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => setDrag(null)}
      >
        <i className="ring r1" />
        <i className="ring r2" />
        <i className="ring r3" />
        {sp.on && sp.mode === "rotate" && <i className="orbit" />}

        {others.map(([id, m]) => (
          <div key={id} className="dot other" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} title={m.name}>
            {countryFlag(m.country) || m.name.slice(0, 1).toUpperCase()}
          </div>
        ))}

        <div
          className={`dot mine ${drag === "me" ? "grab" : ""}`}
          style={{ left: `${myPos.x * 100}%`, top: `${myPos.y * 100}%` }}
          onPointerDown={startDrag("me")}
          title="You"
        >
          {countryFlag(me?.country) || "You"}
        </div>

        <div
          ref={srcRef}
          className={`dot source ${sp.on ? "live" : ""} ${canControl ? "movable" : ""}`}
          onPointerDown={startDrag("src")}
          title="Sound source"
        >
          <Icon name="music" size={16} />
        </div>
      </div>

      <div className="mono gain-line">
        Your spatial volume: <b>{gainPct}%</b>
        {!sp.on && <span className="muted"> (spatial is off)</span>}
      </div>

      <div className="sec">
        <header className="sec-head">
          <span className="sec-title">Source movement</span>
        </header>
        <GlassNav
          variant="seg"
          items={MODES}
          value={sp.mode}
          onChange={(m) => void send({ type: "spatial", mode: m })}
          disabled={!canControl}
          label="Source movement"
        />
        {sp.mode === "rotate" ? (
          <div className="slider-row">
            <span className="small-text muted">Slow</span>
            <input
              type="range"
              min={3}
              max={40}
              step={1}
              value={43 - Math.round(sp.periodMs / 1000)}
              disabled={!canControl}
              // Left = slow (long loop), right = fast (short loop): period = 43s - slider value.
              onChange={(e) => void send({ type: "spatial", periodMs: (43 - Number(e.target.value)) * 1000 })}
              aria-label="Rotation speed"
              style={{ ["--pct" as string]: `${((43 - Math.round(sp.periodMs / 1000) - 3) / 37) * 100}%` }}
            />
            <span className="small-text muted">Fast</span>
          </div>
        ) : (
          <p className="hint">Drag the music note on the pad to place the source.</p>
        )}
      </div>
    </div>
  );
}
