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
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    void ctx.resume();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.1;
    analyser.minDecibels = -90;
    analyser.maxDecibels = -20;
    ctx.createMediaStreamSource(stream).connect(analyser);
    freq = new Uint8Array(analyser.frequencyBinCount);
    hist.fill(0);
    frames = 0;
    prevSpec = new Float32Array(0);
    fluxPeak = 0.01;
    peak = 0.05;
    binPeak = 0.08;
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

const HIST = 50;
const hist = new Float32Array(HIST);
let hi = 0;
let frames = 0;
let prevFlux = 0;
let fluxPeak = 0.01;
let prevSpec = new Float32Array(0);
let peak = 0.05;
let binPeak = 0.08;
let sens = 5;
export const getSens = () => sens;
export function setSens(v: number) {
  sens = Math.min(10, Math.max(1, v));
  mic = { ...mic };
  emit();
}

/**
 * Call once per animation frame while the lights are drawn. Mutates the shared Mic snapshot in place.
 * Beats come from a bass-energy onset detector: energy of 30-220 Hz against its own last ~0.8 s
 * (mean + variance), rising edge only, with a refractory period. Level and spectrum are normalised by
 * running peaks, so quiet and loud rooms behave alike.
 */
export function pollMic(nowMs: number): Mic {
  if (!mic.on || !analyser || !freq || !ctx) return mic;
  analyser.getByteFrequencyData(freq);
  const hz = ctx.sampleRate / analyser.fftSize;
  // Phone speakers have almost no bass, so detect onsets across 100 Hz - 6 kHz (spectral flux):
  // how much new energy appeared since the previous frame, which catches kicks, snares and hats alike.
  const lo = Math.max(1, Math.round(100 / hz));
  const hiB = Math.min(freq.length - 1, Math.round(6000 / hz));
  if (prevSpec.length !== freq.length) prevSpec = new Float32Array(freq.length);
  let flux = 0;
  let low = 0;
  for (let i = lo; i <= hiB; i++) {
    const v = freq[i] / 255;
    const d = v - prevSpec[i];
    if (d > 0) flux += d;
    prevSpec[i] = v;
    low += v;
  }
  flux /= hiB - lo + 1;
  low /= hiB - lo + 1;

  // Spectrum for the bars: log-spaced from ~40 Hz to ~8 kHz, normalised by a running peak.
  const fMin = 40;
  const fMax = Math.min(8000, ctx.sampleRate / 2 - 1);
  let maxBin = 0;
  for (let b = 0; b < BINS; b++) {
    const f0 = fMin * Math.pow(fMax / fMin, b / BINS);
    const f1 = fMin * Math.pow(fMax / fMin, (b + 1) / BINS);
    const i0 = Math.max(1, Math.round(f0 / hz));
    const i1 = Math.max(i0 + 1, Math.round(f1 / hz));
    let sum = 0;
    for (let i = i0; i < i1; i++) sum += freq[i];
    const v = sum / ((i1 - i0) * 255);
    mic.bins[b] = v;
    if (v > maxBin) maxBin = v;
  }
  binPeak = Math.max(maxBin, binPeak * 0.995, 0.06);
  for (let b = 0; b < BINS; b++) mic.bins[b] = Math.min(1, mic.bins[b] / binPeak);

  peak = Math.max(low, peak * 0.997, 0.03);
  mic.bass = mic.bass * 0.5 + Math.min(1, low / peak) * 0.5;

  let mean = 0;
  for (let i = 0; i < HIST; i++) mean += hist[i];
  mean /= HIST;
  let v = 0;
  for (let i = 0; i < HIST; i++) v += (hist[i] - mean) * (hist[i] - mean);
  const sd = Math.sqrt(v / HIST);
  fluxPeak = Math.max(flux, fluxPeak * 0.998, 0.004);
  const k = 1.3 - sens * 0.1; // sensitivity 1..10 -> k 1.2..0.3
  frames++;
  if (frames > HIST * 2 && flux > mean + k * sd && flux > fluxPeak * 0.15 && flux >= prevFlux && nowMs - lastBeat > 250) {
    lastBeat = nowMs;
    mic.beatAt = nowMs;
  }
  hist[hi] = flux;
  hi = (hi + 1) % HIST;
  prevFlux = flux;
  return mic;
}
