"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioCtx, loadLocalFile, fileKey, useLocalFiles } from "@/lib/localAudio";
import type { Playback, Track } from "@/lib/types";

interface Props {
  track: Track;
  playback: Playback;
  serverNow: () => number;
  onEnded: (qid: string) => void;
  volume: number;
  nudgeMs: number;
  onPlayingChange?: (playing: boolean) => void;
  onBlocked?: (blocked: boolean) => void;
}

const RESYNC_MS = 12; // only re-schedule when more than this far off (restarts are seamless)
const LOOKAHEAD_S = 0.04;

interface Running {
  node: AudioBufferSourceNode;
  qid: string;
  /** AudioContext time at which the buffer offset `offsetMs` plays */
  startCtx: number;
  offsetMs: number;
}

/**
 * Plays the shared position with WebAudio. The source is scheduled with sample accuracy against the
 * room clock, and corrected (seamlessly, by overlapping a new node) when it drifts more than a few ms.
 */
export function LocalPlayer({ track, playback, serverNow, onEnded, volume, nudgeMs, onPlayingChange, onBlocked }: Props) {
  const lib = useLocalFiles();
  const entry = lib.get(track.ytId);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState("");

  const latest = useRef({ track, playback, serverNow, onEnded, volume, nudgeMs, entry });
  latest.current = { track, playback, serverNow, onEnded, volume, nudgeMs, entry };
  const running = useRef<Running | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const endedFor = useRef<string | null>(null);
  const playingRef = useRef(false);

  const stop = useCallback((fadeS = 0.015) => {
    const r = running.current;
    running.current = null;
    if (!r) return;
    const ctx = getAudioCtx();
    try {
      r.node.stop(ctx.currentTime + fadeS);
    } catch {}
  }, []);

  const setPlaying = useCallback(
    (v: boolean) => {
      if (playingRef.current !== v) {
        playingRef.current = v;
        onPlayingChange?.(v);
      }
    },
    [onPlayingChange],
  );

  const sync = useCallback(() => {
    const { track: t, playback: pb, serverNow: sn, onEnded: end, volume: vol, nudgeMs: nudge, entry: en } = latest.current;
    const ctx = getAudioCtx();
    if (ctx.state !== "running") {
      void ctx.resume().catch(() => {});
      onBlocked?.(pb.playing);
    } else onBlocked?.(false);

    if (!gainRef.current) {
      gainRef.current = ctx.createGain();
      gainRef.current.connect(ctx.destination);
    }
    gainRef.current.gain.setTargetAtTime(Math.min(1, Math.max(0, vol)), ctx.currentTime, 0.04);

    if (!en || !pb.playing || ctx.state !== "running") {
      stop();
      setPlaying(false);
      return;
    }

    const durationMs = en.buffer.duration * 1000;
    const latencyMs = ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000;
    // Where the shared timeline is right now, and where our source must be to be heard at that spot.
    const wantMs = pb.positionMs + (sn() - pb.anchorMs) + nudge;
    const targetSrcMs = wantMs + latencyMs;

    if (wantMs >= durationMs) {
      stop();
      setPlaying(false);
      if (endedFor.current !== t.qid) {
        endedFor.current = t.qid;
        end(t.qid);
      }
      return;
    }
    endedFor.current = null;

    const cur = running.current;
    if (cur && cur.qid === t.qid) {
      const srcMs = cur.offsetMs + (ctx.currentTime - cur.startCtx) * 1000;
      (window as unknown as { __lp?: unknown }).__lp = { srcMs, targetSrcMs, drift: srcMs - targetSrcMs };
      if (Math.abs(srcMs - targetSrcMs) <= RESYNC_MS) {
        setPlaying(ctx.currentTime >= cur.startCtx);
        return;
      }
    }

    // (Re)schedule: new node starts at `when` exactly where the timeline will be then; old one stops at `when`.
    const when = ctx.currentTime + LOOKAHEAD_S;
    const atWhenMs = targetSrcMs + LOOKAHEAD_S * 1000;
    let startAt = when;
    let offsetMs = atWhenMs;
    if (atWhenMs < 0) {
      startAt = when + -atWhenMs / 1000; // scheduled start still in the future
      offsetMs = 0;
    }
    if (cur) {
      try {
        cur.node.stop(startAt);
      } catch {}
    }
    const node = ctx.createBufferSource();
    node.buffer = en.buffer;
    node.connect(gainRef.current);
    node.start(startAt, Math.max(0, offsetMs) / 1000);
    running.current = { node, qid: t.qid, startCtx: startAt, offsetMs };
    setPlaying(true);
  }, [onBlocked, setPlaying, stop]);

  useEffect(() => {
    sync();
  }, [track.qid, playback, nudgeMs, volume, entry, sync]);

  useEffect(() => {
    const iv = setInterval(sync, 150);
    // Browsers need a tap before audio may start.
    const gesture = () => void getAudioCtx().resume().then(sync).catch(() => {});
    window.addEventListener("pointerdown", gesture, { passive: true });
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(iv);
      window.removeEventListener("pointerdown", gesture);
      document.removeEventListener("visibilitychange", sync);
      stop(0.01);
    };
  }, [sync, stop]);

  async function onPick(f: File | undefined) {
    if (!f) return;
    setPickError("");
    setPicking(true);
    try {
      if (fileKey(f) !== track.ytId) {
        setPickError("That is a different file. Pick the exact same file that was added.");
        return;
      }
      await loadLocalFile(f);
    } catch {
      setPickError("Could not read that audio file.");
    } finally {
      setPicking(false);
    }
  }

  return (
    <div className="local-player">
      <div className="local-art" aria-hidden>
        <span />
        <span />
        <span />
        <span />
      </div>
      <p className="local-title">{track.title}</p>
      {!entry && (
        <label className="btn local-pick">
          {picking ? "Loading…" : "Pick this file to hear it"}
          <input type="file" accept="audio/*" hidden onChange={(e) => void onPick(e.target.files?.[0])} />
        </label>
      )}
      {!entry && <p className="local-hint">{pickError || `Everyone chooses the same file: ${track.ytId.split("|")[0]}`}</p>}
    </div>
  );
}
