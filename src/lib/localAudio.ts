"use client";

import { useSyncExternalStore } from "react";

/**
 * Local-file playback: the audio is decoded once on each device and played with WebAudio, scheduled
 * on the shared room clock. That is sample-accurate on the device, so devices end up within a few
 * tens of milliseconds of each other (YouTube's player cannot do this).
 */
let ctx: AudioContext | null = null;
export function getAudioCtx(): AudioContext {
  if (!ctx) {
    const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC({ latencyHint: "interactive" });
  }
  return ctx;
}

export interface LocalFile {
  key: string;
  name: string;
  buffer: AudioBuffer;
}

const files = new Map<string, LocalFile>();
let snapshot: ReadonlyMap<string, LocalFile> = new Map(files);
const subs = new Set<() => void>();

/** Same key on every device for the same file. */
export const fileKey = (f: File) => `${f.name}|${f.size}`;

export async function loadLocalFile(f: File): Promise<LocalFile> {
  const existing = files.get(fileKey(f));
  if (existing) return existing;
  const data = await f.arrayBuffer();
  const buffer = await getAudioCtx().decodeAudioData(data);
  const lf = { key: fileKey(f), name: f.name, buffer };
  files.set(lf.key, lf);
  snapshot = new Map(files);
  subs.forEach((s) => s());
  return lf;
}

export function useLocalFiles(): ReadonlyMap<string, LocalFile> {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => snapshot,
    () => snapshot,
  );
}
