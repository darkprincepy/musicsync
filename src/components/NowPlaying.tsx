"use client";

import { useEffect, useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { RoomState } from "@/lib/types";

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
  volume: number;
  setVolume: (v: number) => void;
}

export function NowPlaying({ state, serverNow, send, volume, setVolume }: Props) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(iv);
  }, []);

  const track = state.index >= 0 ? state.queue[state.index] : undefined;
  const pb = state.playback;
  const now = serverNow();
  const waiting = pb.playing && now < pb.anchorMs;
  const pos = pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs;
  const dur = track?.durationMs ?? 0;
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

  function seek(e: React.MouseEvent<HTMLDivElement>) {
    if (!track || dur <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    void send({ type: "seek", positionMs: Math.floor(ratio * dur) });
  }

  return (
    <div className="nowplaying">
      <div className="meta">
        <div className="title">{track ? track.title : "Nothing playing"}</div>
        <div className="artist">
          {track ? `${track.artist} · added by ${track.addedBy}` : "Search a song and add it to the queue"}
        </div>
      </div>

      <div className="seek" onClick={seek} role="slider" aria-label="Seek" aria-valuenow={Math.round(pct)}>
        <div className="seek-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="times">
        <span>{waiting ? "Starting…" : fmt(pos)}</span>
        <span>{dur > 0 ? fmt(dur) : "--:--"}</span>
      </div>

      <div className="controls">
        <button className="icon-btn" onClick={() => void send({ type: "prev" })} aria-label="Previous">
          ⏮
        </button>
        <button
          className="play-btn"
          onClick={() => void send({ type: pb.playing ? "pause" : "play" })}
          aria-label={pb.playing ? "Pause" : "Play"}
        >
          {pb.playing ? "❚❚" : "▶"}
        </button>
        <button className="icon-btn" onClick={() => void send({ type: "next" })} aria-label="Next">
          ⏭
        </button>
        <label className="volume">
          <span aria-hidden>🔈</span>
          <input
            type="range"
            min={0}
            max={100}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Your volume"
          />
        </label>
      </div>
    </div>
  );
}
