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
  volume: number;
}

/**
 * Plays the room's current track in a YouTube embed and keeps it locked to the
 * shared playback anchor: it waits for scheduled starts and corrects drift.
 */
export function Player({ track, playback, serverNow, onEnded, volume }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const readyRef = useRef(false);
  const loadedQidRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastFixRef = useRef(0);

  const latest = useRef({ track, playback, serverNow, onEnded, volume });
  latest.current = { track, playback, serverNow, onEnded, volume };

  const apply = useCallback(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    clearTimeout(timerRef.current);

    const { track: t, playback: pb, serverNow: nowFn, volume: vol } = latest.current;
    p.setVolume(vol);

    if (!t) {
      if (loadedQidRef.current) {
        p.stopVideo();
        loadedQidRef.current = null;
      }
      return;
    }

    const now = nowFn();
    const wantMs = pb.playing ? pb.positionMs + Math.max(0, now - pb.anchorMs) : pb.positionMs;
    const delay = pb.playing ? pb.anchorMs - now : 0;
    const changed = loadedQidRef.current !== t.qid;
    const state = p.getPlayerState();

    if (!pb.playing || delay > 0) {
      // Paused, or waiting for a scheduled start: sit on the start position.
      const startSec = (pb.playing ? pb.positionMs : wantMs) / 1000;
      if (changed) {
        loadedQidRef.current = t.qid;
        p.cueVideoById({ videoId: t.ytId, startSeconds: startSec });
      } else if (Math.abs(p.getCurrentTime() - startSec) > 0.4) {
        p.seekTo(startSec, true);
      }
      if (state === PLAYING || state === BUFFERING) p.pauseVideo();
      if (pb.playing) timerRef.current = setTimeout(() => p.playVideo(), delay);
      return;
    }

    // Should be playing right now.
    if (changed) {
      loadedQidRef.current = t.qid;
      p.loadVideoById({ videoId: t.ytId, startSeconds: wantMs / 1000 });
      return;
    }
    if (state === ENDED) return;
    if (state !== PLAYING && state !== BUFFERING) {
      p.seekTo(wantMs / 1000, true);
      p.playVideo();
      return;
    }
    const driftMs = Math.abs(p.getCurrentTime() * 1000 - wantMs);
    if (state === PLAYING && driftMs > 500 && Date.now() - lastFixRef.current > 3000) {
      lastFixRef.current = Date.now();
      p.seekTo(wantMs / 1000, true);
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
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            readyRef.current = true;
            apply();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === ENDED && latest.current.track) latest.current.onEnded(latest.current.track.qid);
          },
        },
      });
    });
    const iv = setInterval(apply, 2000);
    return () => {
      cancelled = true;
      clearInterval(iv);
      clearTimeout(timerRef.current);
      readyRef.current = false;
      playerRef.current?.destroy?.();
      playerRef.current = null;
    };
  }, [apply]);

  // Re-apply whenever the shared playback changes.
  useEffect(() => {
    apply();
  }, [apply, track?.qid, playback.playing, playback.positionMs, playback.anchorMs, volume]);

  return <div ref={hostRef} className="player-host" />;
}
