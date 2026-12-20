"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomState, SearchItem } from "./types";

export type ClientAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; positionMs: number }
  | { type: "select"; index: number }
  | { type: "remove"; qid: string }
  | { type: "ended"; qid: string }
  | { type: "chat"; text: string }
  | { type: "add"; item: SearchItem };

export interface SendResult {
  ok: boolean;
  error?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const JSON_HEADERS = { "Content-Type": "application/json" };

export function useRoom(roomId: string, clientId: string, name: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockReady, setClockReady] = useState(false);
  const offsetRef = useRef(0);
  const versionRef = useRef(-1);

  /** Server time in ms, corrected by the measured clock offset. */
  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const accept = useCallback((s: RoomState) => {
    // Ignore responses that arrive out of order.
    if (s.v < versionRef.current) return;
    versionRef.current = s.v;
    setState(s);
  }, []);

  // Clock sync: keep the sample with the smallest round trip (least network jitter).
  useEffect(() => {
    let stop = false;
    async function measure(samples: number) {
      let best: { rtt: number; offset: number } | null = null;
      for (let i = 0; i < samples && !stop; i++) {
        const t0 = Date.now();
        try {
          const res = await fetch("/api/time", { cache: "no-store" });
          const data = (await res.json()) as { now: number };
          const t1 = Date.now();
          const rtt = t1 - t0;
          if (!best || rtt < best.rtt) best = { rtt, offset: data.now - (t0 + rtt / 2) };
        } catch {
          /* ignore a failed sample */
        }
        await sleep(250);
      }
      if (best && !stop) {
        offsetRef.current = best.offset;
        setClockReady(true);
      }
    }
    void measure(8);
    const iv = setInterval(() => void measure(4), 60_000);
    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, []);

  // Join, then poll for changes. Presence pings piggyback every 10 seconds.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastPing = 0;
    let fails = 0;

    async function post(type: "join" | "ping") {
      const res = await fetch(`/api/rooms/${roomId}/action`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ clientId, name, type }),
      });
      const data = await res.json();
      return { res, data };
    }

    async function loop() {
      if (stop) return;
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
          const res = await fetch(`/api/rooms/${roomId}?since=${versionRef.current}`, { cache: "no-store" });
          if (res.status === 404) {
            setError("Room not found or expired");
            return;
          }
          const data = await res.json();
          if (data.changed) accept(data.state);
        }
        fails = 0;
      } catch {
        fails += 1;
      }
      const base = document.hidden ? 4000 : 1500;
      timer = setTimeout(() => void loop(), base * (1 + Math.min(fails, 4)));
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
        setError("Network error, please reload");
        return;
      }
      void loop();
    }

    void boot();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [roomId, clientId, name, accept]);

  const send = useCallback(
    async (action: ClientAction): Promise<SendResult> => {
      try {
        const res = await fetch(`/api/rooms/${roomId}/action`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ clientId, name, ...action }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error ?? "Request failed" };
        accept(data.state);
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error" };
      }
    },
    [roomId, clientId, name, accept],
  );

  return { state, error, clockReady, serverNow, send };
}

export type Send = (action: ClientAction) => Promise<SendResult>;
