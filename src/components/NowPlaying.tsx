"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { RoomState } from "@/lib/types";
import { Icon } from "./Icons";

export function fmt(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

interface Props {
  state: RoomState;
  serverNow: () => number;
  send: Send;
  canControl: boolean;
  /** Volume shown on the slider (room volume when synced, else this device's). */
  volume: number;
  setVolume: (v: number) => void;
  volumeLocked: boolean;
}

export function NowPlaying({ state, serverNow, send, canControl, volume, setVolume, volumeLocked }: Props) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(iv);
  }, []);

  const track = state.index >= 0 ? state.queue[state.index] : undefined;
  const pb = state.playback;
  const now = serverNow();
  const waiting = pb.playing && now < pb.anchorMs;
  const dur = track?.durationMs ?? 0;
  // Never show a position past the end of the track (a stale room could otherwise show hours).
  const raw = pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs;
  const pos = dur > 0 ? Math.min(raw, dur) : raw;
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    if (!track || dur <= 0 || !canControl) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    void send({ type: "seek", positionMs: Math.floor(ratio * dur) });
  }

  const nextRepeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
  const lock = canControl ? undefined : "Only admins can control playback";

  return (
    <div className="nowplaying">
      <div className="meta">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={track?.qid ?? "none"}
            className="title"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16 }}
          >
            {track ? track.title : "Nothing playing"}
          </motion.div>
        </AnimatePresence>
        <div className="artist">
          {track ? `${track.artist} · added by ${track.addedBy}` : "Search a song and add it to the queue"}
        </div>
      </div>

      <div
        className={`seek ${canControl ? "" : "locked"}`}
        onClick={seek}
        role="slider"
        aria-label="Seek"
        aria-valuenow={Math.round(pct)}
        title={lock}
      >
        <div className="seek-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="times mono">
        <span>{waiting ? "Starting…" : fmt(pos)}</span>
        <span>{dur > 0 ? fmt(dur) : "--:--"}</span>
      </div>

      <div className="controls">
        <button
          className={`icon-btn toggle ${state.shuffle ? "lit" : ""}`}
          onClick={() => void send({ type: "shuffle", on: !state.shuffle })}
          aria-label="Shuffle"
          aria-pressed={state.shuffle}
          disabled={!canControl}
          title={lock ?? "Shuffle"}
        >
          <Icon name="shuffle" size={19} />
        </button>
        <button
          className="icon-btn"
          onClick={() => void send({ type: "prev" })}
          aria-label="Previous"
          disabled={!canControl}
          title={lock}
        >
          <Icon name="prev" size={22} />
        </button>
        <motion.button
          className="play-btn"
          onClick={() => void send({ type: pb.playing ? "pause" : "play" })}
          aria-label={pb.playing ? "Pause" : "Play"}
          disabled={!canControl}
          title={lock}
          whileTap={{ scale: 0.88 }}
          whileHover={{ scale: 1.05 }}
          transition={{ type: "spring", stiffness: 500, damping: 24 }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={pb.playing ? "pause" : "play"}
              className="play-ico"
              initial={{ opacity: 0, scale: 0.4, rotate: -40 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.4, rotate: 40 }}
              transition={{ duration: 0.12 }}
            >
              <Icon name={pb.playing ? "pause" : "play"} size={24} />
            </motion.span>
          </AnimatePresence>
        </motion.button>
        <button
          className="icon-btn"
          onClick={() => void send({ type: "next" })}
          aria-label="Next"
          disabled={!canControl}
          title={lock}
        >
          <Icon name="next" size={22} />
        </button>
        <button
          className={`icon-btn toggle ${state.repeat !== "off" ? "lit" : ""}`}
          onClick={() => void send({ type: "repeat", mode: nextRepeat })}
          aria-label={`Repeat: ${state.repeat}`}
          aria-pressed={state.repeat !== "off"}
          disabled={!canControl}
          title={lock ?? `Repeat: ${state.repeat}`}
        >
          <Icon name="repeat" size={19} />
          {state.repeat === "one" && <b className="one">1</b>}
        </button>
        <label className="volume">
          <Icon name="volume" size={17} />
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            disabled={volumeLocked}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume"
            style={{ ["--pct" as string]: `${volume}%` }}
          />
        </label>
      </div>
    </div>
  );
}
