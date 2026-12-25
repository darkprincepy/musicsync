"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Playback, Track } from "@/lib/types";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

// YouTube IFrame player states
const ENDED = 0;
const PLAYING = 1;
const BUFFERING = 3;

/** The video is only a visual; a small stream starts much faster and rebuffers less on mobile data. */
function setLowQuality(p: any) {
  try {
    const c = (navigator as any).connection;
    const slow = c && (c.saveData || (c.effectiveType && c.effectiveType !== "4g") || (c.downlink && c.downlink < 4));
    p?.setPlaybackQuality?.(slow ? "tiny" : "small");
  } catch {}
}

let apiPromise: Promise<any> | null = null;
function loadYouTubeApi(): Promise<any> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve) => {
    if (window.YT?.Player) {
      resolve(window.YT);
      return;
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
  return apiPromise;
}

interface Props {
  track: Track | null;
  playback: Playback;
  serverNow: () => number;
  onEnded: (qid: string) => void;
  /** Called when the video cannot be played on this device (removed, not embeddable...). */
  onError: (qid: string) => void;
  volume: number;
  /** Per-device timing nudge: positive plays this device that many ms ahead. */
  nudgeMs: number;
  /** True once the video is really playing on this device (used to hide YouTube's own overlay). */
  onPlayingChange?: (playing: boolean) => void;
  /** True when the browser refuses to start sound until the user taps the page. */
  onBlocked?: (blocked: boolean) => void;
}

const NUDGE_MIN_MS = 120; // correct smaller drifts by briefly speeding up / slowing down (no seek, no rebuffer)
const DRIFT_MS = 1400; // only seek when this far off
const SETTLE_MIN_MS = 1500; // wait this long after a seek before judging its accuracy
const MAX_COMP_MS = 1500;

/**
 * Plays the room's current track in a YouTube embed and keeps it locked to the
 * shared playback anchor: it waits for scheduled starts and corrects drift.
 */
export function Player({ track, playback, serverNow, onEnded, onError, volume, nudgeMs, onPlayingChange, onBlocked }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const readyRef = useRef(false);
  const loadedQidRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastFixRef = useRef(0);
  /** A seek is waiting to be judged: did the player land early or late? */
  const fixPendingRef = useRef(false);
  /** Learned seek/start latency: how late this device's player lands after a seek. */
  const compRef = useRef(250);

  /** performance.now() when the player last stopped buffering (drift is not judged right after). */
  const settledAtRef = useRef(0);
  const rateTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const attemptsRef = useRef(0);
  const blockedRef = useRef(false);
  const setBlocked = (b: boolean) => {
    if (blockedRef.current === b) return;
    blockedRef.current = b;
    latest.current.onBlocked?.(b);
  };

  const latest = useRef({ track, playback, serverNow, onEnded, onError, volume, nudgeMs, onPlayingChange, onBlocked });
  latest.current = { track, playback, serverNow, onEnded, onError, volume, nudgeMs, onPlayingChange, onBlocked };

  const apply = useCallback(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    clearTimeout(timerRef.current);

    const { track: t, playback: pb, serverNow: nowFn, nudgeMs: nudge } = latest.current;

    if (!t) {
      if (loadedQidRef.current) {
        p.stopVideo();
        loadedQidRef.current = null;
      }
      return;
    }

    const now = nowFn();
    const comp = compRef.current;
    const wantMs = (pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs) + nudge;
    const delay = pb.playing ? pb.anchorMs - nudge - now : 0;
    const changed = loadedQidRef.current !== t.qid;
    const state = p.getPlayerState();

    if (!pb.playing || delay > 0) {
      // Paused, or waiting for a scheduled start: sit on the start position.
      const startSec = (pb.playing ? pb.positionMs : wantMs) / 1000;
      if (changed) {
        loadedQidRef.current = t.qid;
        p.cueVideoById({ videoId: t.ytId, startSeconds: startSec });
      } else if (Math.abs(p.getCurrentTime() - startSec) > 0.3) {
        p.seekTo(startSec, true);
      }
      if (state === PLAYING || state === BUFFERING) p.pauseVideo();
      // Start a little early: the player takes ~comp ms to actually produce sound.
      if (pb.playing) {
        timerRef.current = setTimeout(
          () => {
            lastFixRef.current = Date.now();
            fixPendingRef.current = true;
            p.playVideo();
          },
          Math.max(0, delay - Math.min(comp, 600)),
        );
      }
      return;
    }

    // Should be playing right now.
    if (changed) {
      loadedQidRef.current = t.qid;
      lastFixRef.current = Date.now();
      fixPendingRef.current = true;
      p.loadVideoById({ videoId: t.ytId, startSeconds: Math.max(0, wantMs + comp) / 1000 });
      return;
    }
    if (state === ENDED) return;
    if (state !== PLAYING && state !== BUFFERING) {
      // Give a freshly issued load/seek time to start before issuing another.
      if (Date.now() - lastFixRef.current < 1500) return;
      // Asked to play several times and still nothing: the browser wants a tap first.
      if (++attemptsRef.current >= 2) setBlocked(true);
      lastFixRef.current = Date.now();
      fixPendingRef.current = true;
      p.seekTo(Math.max(0, wantMs + comp) / 1000, true);
      p.playVideo();
      return;
    }
    if (state !== PLAYING) return;
    attemptsRef.current = 0;
    setBlocked(false);

    const signed = p.getCurrentTime() * 1000 - wantMs; // negative = this device is behind
    const since = Date.now() - lastFixRef.current;

    // Learn how late this device lands after a seek, so the next correction aims better.
    if (fixPendingRef.current && since > SETTLE_MIN_MS) {
      fixPendingRef.current = false;
      if (Math.abs(signed) > 80) {
        compRef.current = Math.min(MAX_COMP_MS, Math.max(0, compRef.current - signed * 0.6));
      }
    }

    // Right after buffering the clock is meaningless; wait before judging drift.
    if (performance.now() - settledAtRef.current < 2500) return;

    if (Math.abs(signed) > DRIFT_MS && since > 4000) {
      lastFixRef.current = Date.now();
      fixPendingRef.current = true;
      p.seekTo(Math.max(0, wantMs + comp) / 1000, true);
    } else if (Math.abs(signed) > NUDGE_MIN_MS && !rateTimerRef.current) {
      // Catch up (or wait) by changing speed for a moment: 1.25x gains 250 ms per second.
      const behind = signed < 0;
      const burst = Math.min(3000, (Math.abs(signed) / 0.25));
      try {
        p.setPlaybackRate(behind ? 1.25 : 0.75);
        rateTimerRef.current = setTimeout(() => {
          rateTimerRef.current = undefined;
          try {
            playerRef.current?.setPlaybackRate(1);
          } catch {}
        }, burst);
      } catch {}
    }
  }, []);

  // Create the player once.
  useEffect(() => {
    let cancelled = false;
    void loadYouTubeApi().then((YT) => {
      if (cancelled || !hostRef.current) return;
      const mount = document.createElement("div");
      hostRef.current.appendChild(mount);
      playerRef.current = new YT.Player(mount, {
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          controls: 0,
          disablekb: 1,
          rel: 0,
          modestbranding: 1,
          fs: 0,
          iv_load_policy: 3,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
            apply();
            playerRef.current?.setVolume?.(Math.round(latest.current.volume));
          },
          onStateChange: (e: { data: number }) => {
            latest.current.onPlayingChange?.(e.data === PLAYING);
            if (e.data === BUFFERING) settledAtRef.current = Number.POSITIVE_INFINITY;
            if (e.data === PLAYING && settledAtRef.current === Number.POSITIVE_INFINITY) settledAtRef.current = performance.now();
            if (e.data === PLAYING || e.data === BUFFERING) setLowQuality(playerRef.current);
            if (e.data === PLAYING) {
              attemptsRef.current = 0;
              setBlocked(false);
            }
            if (e.data === ENDED && latest.current.track) latest.current.onEnded(latest.current.track.qid);
          },
          onError: () => {
            if (latest.current.track) latest.current.onError(latest.current.track.qid);
          },
        },
      });
    });
    const iv = setInterval(apply, 500);
    // A tap anywhere is the "user gesture" browsers require before sound: retry playback right then.
    const onGesture = () => {
      lastFixRef.current = 0;
      apply();
    };
    window.addEventListener("pointerdown", onGesture, { passive: true });
    const onVis = () => {
      if (!document.hidden) {
        lastFixRef.current = 0;
        apply();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(iv);
      window.removeEventListener("pointerdown", onGesture);
      document.removeEventListener("visibilitychange", onVis);
      clearTimeout(timerRef.current);
      clearTimeout(rateTimerRef.current);
      readyRef.current = false;
      playerRef.current?.destroy?.();
      playerRef.current = null;
    };
  }, [apply]);

  // Volume changes often (spatial audio moves it continuously), so it has its own cheap effect.
  useEffect(() => {
    if (readyRef.current) playerRef.current?.setVolume?.(Math.round(Math.min(100, Math.max(0, volume))));
  }, [volume]);

  // Re-apply whenever the shared playback changes.
  useEffect(() => {
    apply();
    if (readyRef.current) playerRef.current?.setVolume?.(Math.round(Math.min(100, Math.max(0, latest.current.volume))));
  }, [apply, track?.qid, playback.playing, playback.positionMs, playback.anchorMs, nudgeMs]);

  return <div ref={hostRef} className="player-host" />;
}
