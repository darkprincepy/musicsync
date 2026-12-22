"use client";

import { useEffect } from "react";

/**
 * Plays a click on every beat of a grid aligned to *server* time, so every
 * device that turns it on ticks together. Handy for checking how well devices are in sync.
 */
export function useMetronome(on: boolean, bpm: number, serverNow: () => number) {
  useEffect(() => {
    if (!on) return;
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    void ctx.resume();
    const beatMs = 60_000 / bpm;
    let lastBeat = -1;

    function click(when: number, accent: boolean) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = accent ? 1568 : 1046;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.35, when + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(when);
      osc.stop(when + 0.08);
    }

    const iv = setInterval(() => {
      const now = serverNow();
      for (let k = Math.floor(now / beatMs) + 1; k * beatMs - now < 250; k++) {
        if (k <= lastBeat) continue;
        lastBeat = k;
        click(ctx.currentTime + (k * beatMs - now) / 1000, k % 4 === 0);
      }
    }, 40);

    return () => {
      clearInterval(iv);
      void ctx.close();
    };
  }, [on, bpm, serverNow]);
}
