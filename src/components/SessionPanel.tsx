"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { ClockStats, Send } from "@/lib/useRoom";
import { useMetronome } from "@/lib/useMetronome";
import { setMetro, useMetroState } from "@/lib/metroStore";
import type { Perm, RoomState } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { PeoplePanel } from "./PeoplePanel";
import { QrModal } from "./QrModal";

const PERM_ITEMS = [
  { id: "everyone" as Perm, label: "Everyone", icon: <Icon name="users" size={16} /> },
  { id: "admins" as Perm, label: "Admins", icon: <Icon name="crown" size={16} /> },
];

export const NUDGE_STEP = 50;
export const NUDGE_MAX = 2000;

interface Props {
  state: RoomState;
  roomId: string;
  clientId: string;
  name: string;
  onRename: (name: string) => void;
  clock: ClockStats | null;
  serverNow: () => number;
  send: Send;
  isAdmin: boolean;
  canControl: boolean;
  volSync: boolean;
  setVolSync: (v: boolean) => void;
  baseVolume: number;
  setBaseVolume: (v: number) => void;
  nudge: number;
  setNudge: (v: number) => void;
}

function Section({ icon, title, right, children }: { icon: string; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="sec">
      <header className="sec-head">
        <span className="sec-title">
          <Icon name={icon} size={16} />
          {title}
        </span>
        {right}
      </header>
      {children}
    </section>
  );
}

export function SessionPanel(p: Props) {
  const { state, roomId, clientId, clock, serverNow, send, isAdmin, canControl } = p;
  const [qr, setQr] = useState(false);
  const [draft, setDraft] = useState(p.name);
  useEffect(() => setDraft(p.name), [p.name]);
  const { on: metro, bpm } = useMetroState();
  const setBpm = (v: number) => setMetro({ bpm: v });
  useMetronome(metro, bpm, serverNow);

  const people = Object.keys(state.members).length;
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/room/${roomId}`;
  const n = (v: number | undefined, d = 1) => (v === undefined ? "--" : v.toFixed(d));

  return (
    <div className="panel session">
      <div className="room-title">
        <h2>
          <span className="hash">#</span> Room {roomId}
        </h2>
        <button className="chip" onClick={() => setQr(true)}>
          <Icon name="qr" size={18} />
          QR
        </button>
      </div>

      <form
        className="name-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) p.onRename(draft);
        }}
      >
        <label htmlFor="my-name">Your name</label>
        <input
          id="my-name"
          className="input"
          value={draft}
          maxLength={24}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft.trim() && draft.trim() !== p.name && p.onRename(draft)}
        />
        <AnimatePresence>
          {draft.trim() !== p.name && draft.trim() && (
            <motion.button
              className="btn small"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
            >
              Save
            </motion.button>
          )}
        </AnimatePresence>
      </form>

      <div className="mono stats" title="Clock sync quality between this device and the server">
        <span>Offset: {n(clock?.offset)}ms</span>
        <span>RTT: {n(clock?.rtt)}ms</span>
        <span>OL: {n(clock?.ol, 0)}ms</span>
        <span>
          NTP: {clock?.samples ?? 0}/{clock?.max ?? 16}
        </span>
      </div>

      <Section icon="session" title="Playback permissions">
        <GlassNav
          variant="seg"
          items={PERM_ITEMS}
          value={state.perm}
          onChange={(v) => void send({ type: "perm", value: v })}
          disabled={!isAdmin}
          label="Who can control playback"
        />
        {!isAdmin && <p className="hint">Only admins can change this.</p>}
        <p className="hint">Everyone can add songs to the queue. The room owner can make others admins.</p>
      </Section>

      <Section
        icon="volume"
        title="Global volume"
        right={
          <label className="switch-row">
            <span>SYNC</span>
            <button
              type="button"
              role="switch"
              aria-checked={p.volSync}
              className={`switch ${p.volSync ? "on" : ""}`}
              onClick={() => p.setVolSync(!p.volSync)}
              title="When on, your volume follows the room's volume"
            >
              <i />
            </button>
          </label>
        }
      >
        <div className="slider-row">
          <Icon name="volume" size={18} />
          <input
            type="range"
            min={0}
            max={100}
            value={p.baseVolume}
            disabled={p.volSync && !canControl}
            onChange={(e) => p.setBaseVolume(Number(e.target.value))}
            aria-label="Volume"
            style={{ ["--pct" as string]: `${p.baseVolume}%` }}
          />
          <span className="mono pct">{p.baseVolume}%</span>
        </div>
        {p.volSync && !canControl && <p className="hint">Only admins can change the synced volume.</p>}
      </Section>

      <Section icon="timer" title="Timing nudge" right={<span className="chip static mono">{NUDGE_STEP}ms step</span>}>
        <div className="nudge">
          <button className="icon-btn" onClick={() => p.setNudge(Math.max(-NUDGE_MAX, p.nudge - NUDGE_STEP))} aria-label="Play later">
            <Icon name="minus" size={20} />
          </button>
          <button className="nudge-val mono" onClick={() => p.setNudge(0)} title="Tap to reset">
            {p.nudge > 0 ? "+" : ""}
            {p.nudge}ms
          </button>
          <button className="icon-btn" onClick={() => p.setNudge(Math.min(NUDGE_MAX, p.nudge + NUDGE_STEP))} aria-label="Play earlier">
            <Icon name="plus" size={20} />
          </button>
        </div>
        <p className="hint">
          If this device sounds late (Bluetooth speakers do), press + to play it earlier. Only affects this device.
        </p>
        <div className="metro-row">
          <button className={`chip mono ${metro ? "lit" : ""}`} onClick={() => setMetro({ on: !metro })} aria-pressed={metro}>
            <Icon name="metronome" size={16} />
            metronome
          </button>
          {metro && (
            <label className="bpm">
              <input
                type="range"
                min={60}
                max={180}
                step={5}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                aria-label="Metronome BPM"
                style={{ ["--pct" as string]: `${((bpm - 60) / 120) * 100}%` }}
              />
              <span className="mono">{bpm} bpm</span>
            </label>
          )}
        </div>
        {metro && (
          <p className="hint">
            Every device with the metronome on clicks at the same moment. Use it to hear sync errors.
            {state.rgb.on && state.rgb.beatMetro ? " The edge lighting pulses on every click." : ""}
          </p>
        )}
      </Section>

      <Section
        icon="users"
        title="Connected users"
        right={<span className="count-pill">{people}</span>}
      >
        <PeoplePanel state={state} clientId={clientId} send={send} />
      </Section>

      <AnimatePresence>{qr && <QrModal key="qr" url={link} roomId={roomId} onClose={() => setQr(false)} />}</AnimatePresence>
    </div>
  );
}
