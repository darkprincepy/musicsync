"use client";

import { useSyncExternalStore } from "react";

/**
 * Optional, per-device beat detection from the microphone. The YouTube player's audio is not
 * readable by the page, but the device's mic hears the music through the speakers, so a simple
 * bass-onset detector gives real beats (and a live spectrum for the bars). Nothing is recorded
 * or sent anywhere; the audio is only analysed locally.
 */
export interface Mic {
  on: boolean;
  error: string;
  /** 0..1 smoothed bass energy */
  bass: number;
  /** performance.now() of the most recent detected beat */
  beatAt: number;
  /** 0..1 magnitudes, low to high pitch */
  bins: Float32Array;
}

const BINS = 32;
let mic: Mic = { on: false, error: "", bass: 0, beatAt: -1e9, bins: new Float32Array(BINS) };
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let stream: MediaStream | null = null;
let freq: Uint8Array<ArrayBuffer> | null = null;
let avg = 0;
let lastBeat = -1e9;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const getMic = () => mic;
export function useMicState(): Mic {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => mic,
    () => mic,
  );
}

export async function enableMic(): Promise<void> {
  if (mic.on) return;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone is not available in this browser (needs https).");
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    void ctx.resume();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.55;
    ctx.createMediaStreamSource(stream).connect(analyser);
    freq = new Uint8Array(analyser.frequencyBinCount);
    avg = 0;
    mic = { ...mic, on: true, error: "" };
  } catch (e) {
    disableMic();
    mic = { ...mic, on: false, error: e instanceof Error && e.name === "NotAllowedError" ? "Microphone permission was denied." : e instanceof Error ? e.message : "Could not start the microphone." };
  }
  emit();
}

export function disableMic(): void {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  void ctx?.close();
  ctx = null;
  analyser = null;
  mic = { ...mic, on: false, bass: 0 };
  emit();
}

/** Call once per animation frame while the lights are drawn. Mutates the shared Mic snapshot in place. */
export function pollMic(nowMs: number): Mic {
  if (!mic.on || !analyser || !freq) return mic;
  analyser.getByteFrequencyData(freq);
  // ~43 Hz per bin at 44.1kHz / 1024: bins 1..5 are the kick/bass, the rest is spread over BINS bars (log-ish).
  let bass = 0;
  for (let i = 1; i <= 5; i++) bass += freq[i];
  bass /= 5 * 255;
  const n = freq.length;
  for (let b = 0; b < BINS; b++) {
    const lo = Math.floor(Math.pow(b / BINS, 2) * (n * 0.6)) + 1;
    const hi = Math.max(lo + 1, Math.floor(Math.pow((b + 1) / BINS, 2) * (n * 0.6)) + 1);
    let s = 0;
    for (let i = lo; i < hi; i++) s += freq[i];
    mic.bins[b] = s / ((hi - lo) * 255);
  }
  mic.bass = mic.bass * 0.6 + bass * 0.4;
  // Onset: bass jumps well above its running average, with a refractory period.
  if (bass > avg * 1.3 + 0.04 && bass > 0.25 && nowMs - lastBeat > 230) {
    lastBeat = nowMs;
    mic.beatAt = nowMs;
  }
  avg = avg * 0.94 + bass * 0.06;
  return mic;
}
