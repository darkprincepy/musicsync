"use client";

import { useEffect, useRef } from "react";

/** 1 second of silence as a WAV data URI (built once). */
function silentWav(): string {
  const sr = 8000;
  const n = sr;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  w(36, "data");
  v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return "data:audio/wav;base64," + btoa(bin);
}

/**
 * Helps playback survive the screen turning off or the tab going to the background: a silent looping
 * audio element marks the page as "playing media" (so the browser is less eager to freeze it), and the
 * Media Session shows lock-screen / notification info. Browsers still have the last word, especially
 * on phones, but this is what a web page can do.
 */
export function useKeepAlive(active: boolean, title: string, artist: string, thumb: string | undefined, onToggle?: (play: boolean) => void) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const toggle = useRef(onToggle);
  toggle.current = onToggle;

  useEffect(() => {
    if (!audio.current) {
      const a = new Audio(silentWav());
      a.loop = true;
      a.volume = 0.01;
      a.setAttribute("playsinline", "");
      audio.current = a;
    }
    const a = audio.current;
    const start = () => void a.play().catch(() => {});
    if (active) {
      start();
      // Needs a user gesture the first time; retry on the next tap.
      window.addEventListener("pointerdown", start, { once: true, passive: true });
    } else a.pause();
    return () => window.removeEventListener("pointerdown", start);
  }, [active]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || "MusicSync",
      artist,
      artwork: thumb ? [{ src: thumb, sizes: "480x360", type: "image/jpeg" }] : [],
    });
    navigator.mediaSession.playbackState = active ? "playing" : "paused";
    const set = (k: MediaSessionAction, f: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(k, f);
      } catch {}
    };
    set("play", () => toggle.current?.(true));
    set("pause", () => toggle.current?.(false));
    return () => {
      set("play", null);
      set("pause", null);
    };
  }, [active, title, artist, thumb]);
}
