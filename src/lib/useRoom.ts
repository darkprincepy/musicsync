"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyAction } from "./reducer";
import type { Action, Perm, Repeat, RgbMode, RoomState, SearchItem, SpatialMode } from "./types";

export type ClientAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; positionMs: number }
  | { type: "select"; index: number }
  | { type: "remove"; qid: string }
  | { type: "ended"; qid: string; force?: boolean }
  | { type: "chat"; text: string }
  | { type: "add"; item: SearchItem }
  | { type: "perm"; value: Perm }
  | { type: "gvol"; value: number }
  | { type: "repeat"; mode: Repeat }
  | { type: "shuffle"; on: boolean }
  | { type: "admin"; target: string; on: boolean }
  | { type: "pos"; x: number; y: number }
  | { type: "ping" }
  | {
      type: "rgb";
      on?: boolean;
      mode?: RgbMode;
      speed?: number;
      brightness?: number;
      width?: number;
      glow?: number;
      hue?: number;
      bpm?: number;
      sat?: number;
      colors?: string[];
      reverse?: boolean;
      sidesOnly?: boolean;
      beat?: boolean;
      beatDepth?: number;
      beatDecay?: number;
      beatMetro?: boolean;
      reset?: boolean;
      align?: boolean;
    }
  | { type: "spatial"; on?: boolean; mode?: SpatialMode; periodMs?: number; sx?: number; sy?: number };

export interface SendResult {
  ok: boolean;
  error?: string;
}

/** Clock-sync quality, shown in the Session tab. */
export interface ClockStats {
  /** server time minus this device's time, ms */
  offset: number;
  /** best (lowest) round trip, ms */
  rtt: number;
  /** estimated one-way latency, ms */
  ol: number;
  samples: number;
  max: number;
}

/**
 * Settings-type actions are applied on this device the instant they are pressed, using the same
 * reducer as the server, so switches and sliders never wait for the network. The server's answer
 * replaces the guess a moment later. Playback actions are not guessed: their start time has to
 * come from the server so every device lines up.
 */
const OPTIMISTIC = new Set(["perm", "gvol", "repeat", "shuffle", "admin", "pos", "spatial", "rgb"]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const JSON_HEADERS = { "Content-Type": "application/json" };
const MAX_SAMPLES = 16;

export function useRoom(roomId: string, clientId: string, name: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState<ClockStats | null>(null);
  const [guess, setGuess] = useState<RoomState | null>(null);
  const offsetRef = useRef(0);
  const versionRef = useRef(-1);
  const serverState = useRef<RoomState | null>(null);
  const guessRef = useRef<RoomState | null>(null);
  const pendingRef = useRef(0);
  // The name can change (rename) without restarting the connection.
  const nameRef = useRef(name);
  nameRef.current = name;

  /** Server time in ms, corrected by the measured clock offset. */
  const serverNow = useCallback(() => performance.timeOrigin + performance.now() + offsetRef.current, []);

  const accept = useCallback((s: RoomState) => {
    // Ignore responses that arrive out of order, or that we already have.
    if (s.v <= versionRef.current) return;
    versionRef.current = s.v;
    serverState.current = s;
    setState(s);
  }, []);

  // Clock sync (NTP style). Keeps a rolling window of samples and trusts the
  // ones with the smallest round trip, because those have the least jitter.
  useEffect(() => {
    let stop = false;
    const samples: { rtt: number; offset: number }[] = [];

    function publish() {
      if (samples.length === 0) return;
      const sorted = [...samples].sort((a, b) => a.rtt - b.rtt);
      const best = sorted.slice(0, Math.max(3, Math.ceil(sorted.length / 4)));
      const offset = best.reduce((sum, x) => sum + x.offset, 0) / best.length;
      offsetRef.current = offset;
      setClock({
        offset,
        rtt: sorted[0].rtt,
        ol: sorted[0].rtt / 2,
        samples: samples.length,
        max: MAX_SAMPLES,
      });
    }

    async function measure(count: number, gap: number) {
      for (let i = 0; i < count && !stop; i++) {
        const t0 = performance.timeOrigin + performance.now();
        try {
          const res = await fetch(`/api/time?t=${t0}`, { cache: "no-store" });
          const data = (await res.json()) as { now: number };
          const t1 = performance.timeOrigin + performance.now();
          const rtt = t1 - t0;
          samples.push({ rtt, offset: data.now - (t0 + rtt / 2) });
          if (samples.length > MAX_SAMPLES) samples.shift();
          if (i === 3 || i === count - 1) publish();
        } catch {
          /* ignore a failed sample */
        }
        await sleep(gap);
      }
      publish();
    }

    void measure(12, 120);
    const iv = setInterval(() => void measure(4, 150), 30_000);
    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, []);

  // Join, then long-poll for changes. Presence pings piggyback every 10 seconds.
  useEffect(() => {
    let stop = false;
    const ctrl = new AbortController();
    let lastPing = 0;
    let fails = 0;

    async function post(type: "join" | "ping") {
      const res = await fetch(`/api/rooms/${roomId}/action`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ clientId, name: nameRef.current, type }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      return { res, data };
    }

    async function loop() {
      while (!stop) {
        try {
          if (Date.now() - lastPing > 10_000) {
            lastPing = Date.now();
            const { res, data } = await post("ping");
            if (res.status === 404) {
              setError("Room not found or expired");
              return;
            }
            if (res.ok) accept(data.state);
          } else {
            // The server holds this request until something changes (max ~8s).
            const res = await fetch(`/api/rooms/${roomId}?since=${versionRef.current}&wait=1`, {
              cache: "no-store",
              signal: ctrl.signal,
            });
            if (res.status === 404) {
              setError("Room not found or expired");
              return;
            }
            const data = await res.json();
            if (data.changed) accept(data.state);
          }
          fails = 0;
          // A short breather avoids a hot loop if the server answers instantly.
          await sleep(document.hidden ? 1500 : 60);
        } catch {
          if (stop) return;
          fails += 1;
          await sleep(800 * Math.min(fails, 6));
        }
      }
    }

    async function boot() {
      try {
        const { res, data } = await post("join");
        if (!res.ok) {
          setError(data.error ?? "Could not join this room");
          return;
        }
        lastPing = Date.now();
        accept(data.state);
      } catch {
        if (!stop) setError("Network error, please reload");
        return;
      }
      void loop();
    }

    void boot();
    return () => {
      stop = true;
      ctrl.abort();
    };
  }, [roomId, clientId, accept]);

  const send = useCallback(
    async (action: ClientAction): Promise<SendResult> => {
      const base = guessRef.current ?? serverState.current;
      const guessIt = OPTIMISTIC.has(action.type) && base;
      if (guessIt) {
        const r = applyAction(base, clientId, nameRef.current, action as Action, serverNow(), () => "local");
        guessRef.current = r.state;
        setGuess(r.state);
        pendingRef.current += 1;
      }
      try {
        const res = await fetch(`/api/rooms/${roomId}/action`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ clientId, name: nameRef.current, ...action }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error ?? "Request failed" };
        accept(data.state);
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error" };
      } finally {
        if (guessIt && --pendingRef.current <= 0) {
          pendingRef.current = 0;
          guessRef.current = null;
          setGuess(null);
        }
      }
    },
    [roomId, clientId, accept, serverNow],
  );

  return { state: guess ?? state, error, clock, clockReady: clock !== null, serverNow, send };
}

export type Send = (action: ClientAction) => Promise<SendResult>;
