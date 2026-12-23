"use client";

import { useSyncExternalStore } from "react";

/** Tiny shared store: the metronome (Session tab) and the edge lighting both read it on this device. */
export interface MetroState {
  on: boolean;
  bpm: number;
}
let state: MetroState = { on: false, bpm: 100 };
const subs = new Set<() => void>();

export const getMetro = () => state;
export function setMetro(patch: Partial<MetroState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export function useMetroState(): MetroState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
}
