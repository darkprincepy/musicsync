"use client";

import { useCallback, useEffect, useRef } from "react";

/** Calls `fn` at most every `ms`, always delivering the last value (so a slider ends on the right number). */
export function useThrottled<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(
    (...args: A) => {
      clearTimeout(timer.current);
      const wait = ms - (Date.now() - last.current);
      if (wait <= 0) {
        last.current = Date.now();
        fnRef.current(...args);
      } else {
        timer.current = setTimeout(() => {
          last.current = Date.now();
          fnRef.current(...args);
        }, wait);
      }
    },
    [ms],
  );
}
