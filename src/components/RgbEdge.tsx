"use client";

import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { pollMic } from "@/lib/audioBeat";
import { getMetro } from "@/lib/metroStore";
import type { Rgb } from "@/lib/types";

type RGB = [number, number, number];
const hex = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Colour at position p (0..1, wraps) around the palette. */
function colorAt(pal: RGB[], p: number): RGB {
  const n = pal.length;
  if (n === 1) return pal[0];
  const x = (((p % 1) + 1) % 1) * n;
  const i = Math.floor(x);
  return mix(pal[i % n], pal[(i + 1) % n], x - i);
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Full-screen RGB edge lighting drawn on one canvas (no CSS blur layers, so it stays smooth on phones).
 * Everything is derived from the shared room clock, so all devices light up in step. The clock is
 * slewed instead of jumped, which keeps motion fluid.
 */
export function RgbEdge({ rgb, serverNow }: { rgb: Rgb; serverNow: () => number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cfg = useRef({ rgb, serverNow });
  cfg.current = { rgb, serverNow };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let W = 0;
    let H = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    window.addEventListener("resize", resize);

    let off: number | null = null;
    let raf = 0;
    let micBeatCount = 0;
    let micBeatSeen = -1;
    const R = 0; // square: browsers draw into the full rectangle, so rounded corners would be cut off
    const rr = (x: number, y: number, w: number, h: number, r: number) => {
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    const pad = (w: number) => {
      // The lit frame: rounded outer rect minus rounded inner rect.
      ctx.beginPath();
      rr(0, 0, W, H, R);
      rr(w, w, W - 2 * w, H - 2 * w, R - w);
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { rgb: r, serverNow: sn } = cfg.current;
      const perf = performance.now();
      const target = sn() - perf;
      if (off === null || Math.abs(target - off) > 400) off = target;
      else off += (target - off) * 0.04;
      const now = off + perf;
      const t = now - r.anchorMs;

      const pal = (r.colors?.length ? r.colors : ["#ff2a2a", "#2aff6a", "#2a5cff"]).map(hex);
      const mic = pollMic(perf);
      const metro = getMetro();
      const metroBeat = r.beatMetro && metro.on;
      const alwaysBeat = r.mode === "pulse" || r.mode === "glow" || r.mode === "bars";
      const beating = alwaysBeat || r.beat || metroBeat || mic.on;

      // Beat level 1 -> 0 after each beat, and a beat counter shared by every device (grid / metronome).
      let lv = 1;
      let beatIdx = 0;
      let since = 1e9; // ms since the last beat
      const decayK = 1 + (r.beatDecay - 1) * 0.9;
      if (mic.on) {
        const ago = perf - mic.beatAt;
        const decayMs = 900 / (0.6 + r.beatDecay * 0.35);
        lv = Math.min(1, Math.max(Math.exp(-ago / decayMs), mic.bass * 0.3));
        since = ago;
        if (mic.beatAt !== micBeatSeen) {
          micBeatSeen = mic.beatAt;
          micBeatCount++;
        }
        beatIdx = micBeatCount;
      } else if (beating) {
        const beatMs = 60_000 / (metroBeat ? metro.bpm : r.bpm);
        const origin = metroBeat ? 0 : r.anchorMs;
        const x = (now - origin) / beatMs;
        beatIdx = Math.floor(x);
        const phase = x - beatIdx;
        since = phase * beatMs;
        lv = Math.pow(1 - phase, decayK) * Math.min(1, (phase * beatMs) / 8 + 0.35);
      }
      const depth = r.beatDepth / 100;
      const fac = beating ? 1 - depth + depth * lv : 1;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, W, H);

      const dir = r.reverse ? -1 : 1;
      const ang = ((((t / 1000) * r.speed * 30 * dir) % 360) + 360) % 360;
      const rad = (ang * Math.PI) / 180;
      const conic = (stops: [number, string][]) => {
        const g =
          typeof ctx.createConicGradient === "function"
            ? ctx.createConicGradient(rad, W / 2, H / 2)
            : (() => {
                const lg = ctx.createLinearGradient(0, 0, W, H);
                return lg;
              })();
        for (const [p, c] of stops) g.addColorStop(Math.min(1, Math.max(0, p)), c);
        return g;
      };

      // Draw a frame with soft falloff: several widening rings of low alpha stand in for a blur.
      const ring = (fillStyle: CanvasGradient | string, a: number) => {
        const w = r.width;
        const gl = r.glow;
        ctx.fillStyle = fillStyle;
        if (gl > 0) {
          ctx.globalCompositeOperation = "lighter";
          const steps = 10;
          for (let i = steps; i >= 1; i--) {
            const k = i / steps;
            ctx.globalAlpha = a * 0.16 * Math.pow(1 - k, 1.4) + a * 0.02;
            pad(w + gl * 0.9 * k);
            ctx.fill("evenodd");
          }
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = a;
        pad(w);
        ctx.fill("evenodd");
        // Thin bright core line on the very edge makes it look like a lit tube.
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = a * 0.35;
        pad(Math.max(1.5, w * 0.35));
        ctx.fill("evenodd");
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      };

      const spread = r.width * 5 + r.glow * 2.5 + 40;
      if (r.sidesOnly) {
        // Keep only the left and right columns; top and bottom stay dark.
        const S = Math.min(W / 2, r.width + r.glow + (["glow", "bars", "aurora"].includes(r.mode) ? spread : 0) + 6);
        ctx.beginPath();
        ctx.rect(0, 0, S, H);
        ctx.rect(W - S, 0, S, H);
        ctx.clip();
      }

      switch (r.mode) {
        case "rainbow": {
          const stops: [number, string][] = pal.map((c, i) => [i / pal.length, css(c)]);
          stops.push([1, css(pal[0])]);
          ring(conic(stops), fac);
          break;
        }
        case "chase": {
          const head = pal[0];
          const stops: [number, string][] = [[0, "rgba(0,0,0,0)"], [0.4, "rgba(0,0,0,0)"]];
          for (let i = 1; i <= 10; i++) {
            const p = 0.4 + (0.58 * i) / 10;
            stops.push([p, css(colorAt(pal, (i / 10) * 0.9), Math.pow(i / 10, 1.6))]);
          }
          stops.push([0.995, css(mix(head, [255, 255, 255], 0.7))], [1, "rgba(0,0,0,0)"]);
          ring(conic(stops), fac);
          break;
        }
        case "solid":
          ring(css(pal[0]), fac);
          break;
        case "pulse":
          ring(css(colorAt(pal, pal.length > 1 ? (beatIdx % pal.length) / pal.length : 0)), fac);
          break;
        case "glow": {
          // Soft light spilling in from every edge, flashing on the beat (like a stage wash).
          const base = colorAt(pal, beatIdx / Math.max(2, pal.length) + (t / 20000) * r.speed * 0.3 * dir);
          const L = spread * 0.85;
          const sides = r.sidesOnly;
          const a = fac;
          const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number, along: "x" | "y") => {
            const g = ctx.createLinearGradient(x0, y0, x1, y1);
            g.addColorStop(0, css(base, 0.6 * a));
            g.addColorStop(0.4, css(base, 0.18 * a));
            g.addColorStop(1, css(base, 0));
            ctx.fillStyle = g;
            ctx.fillRect(rx, ry, rw, rh);
            void along;
          };
          if (!sides) {
            edge(0, 0, 0, L, 0, 0, W, L, "x");
            edge(0, H, 0, H - L, 0, H - L, W, L, "x");
          }
          edge(0, 0, L, 0, 0, 0, L, H, "y");
          edge(W, 0, W - L, 0, W - L, 0, L, H, "y");
          ring(css(base), 0.8 * fac);
          break;
        }
        case "bars": {
          const nb = Math.max(14, Math.round(W / 14));
          const nv = Math.max(8, Math.round(H / 18));
          const maxLen = Math.min(spread * 0.6, Math.min(W, H) * 0.12);
          const drawBars = (n: number, span: number, place: (i: number, len: number, thick: number, step: number) => void) => {
            const step = span / n;
            for (let i = 0; i < n; i++) {
              const bin = mic.on ? mic.bins[Math.min(31, Math.floor((i / n) * 32))] : 0;
              const seed = hash(beatIdx * 31 + i * 7.13);
              const idle = 0.07 + 0.05 * Math.sin(t / 420 + i * 0.6);
              const synth = 0.18 + 0.82 * seed;
              const hgt = Math.min(1, idle + (mic.on ? Math.min(1, bin * 1.8) : synth * Math.pow(lv, 0.8)) * (0.35 + 0.65 * depth + 0.01));
              const len = Math.max(2, hgt * maxLen);
              ctx.fillStyle = css(colorAt(pal, i / n + (t / 12000) * r.speed * 0.2 * dir));
              place(i, len, Math.max(2, step * 0.62), step);
            }
          };
          ctx.globalAlpha = 0.95;
          drawBars(nb, W, (i, len, th, step) => {
            if (r.sidesOnly) return;
            ctx.fillRect(i * step + (step - th) / 2, H - len, th, len);
            ctx.fillRect(i * step + (step - th) / 2, 0, th, len * 0.6);
          });
          drawBars(nv, H, (i, len, th, step) => {
            ctx.fillRect(0, i * step + (step - th) / 2, len * 0.7, th);
            ctx.fillRect(W - len * 0.7, i * step + (step - th) / 2, len * 0.7, th);
          });
          ctx.globalAlpha = 1;
          break;
        }
        case "aurora": {
          ctx.globalCompositeOperation = "lighter";
          const per = 2 * (W + H);
          const n = 8;
          for (let j = 0; j < n; j++) {
            const p = (j / n + (t / 1000) * r.speed * 0.012 * dir + 8) % 1;
            let d = p * per;
            let x: number;
            let y: number;
            if (d < W) { x = d; y = 0; }
            else if ((d -= W) < H) { x = W; y = d; }
            else if ((d -= H) < W) { x = W - d; y = H; }
            else { d -= W; x = 0; y = H - d; }
            const R = spread * (1.1 + 0.5 * Math.sin(t / 1300 + j * 1.7)) * (0.75 + 0.45 * lv * depth + 0.2);
            const c = colorAt(pal, j / n);
            const g = ctx.createRadialGradient(x, y, 0, x, y, R);
            g.addColorStop(0, css(c, 0.75 * fac));
            g.addColorStop(1, css(c, 0));
            ctx.fillStyle = g;
            ctx.fillRect(x - R, y - R, R * 2, R * 2);
          }
          ctx.globalCompositeOperation = "source-over";
          ring(css(colorAt(pal, (t / 9000) * r.speed * 0.1 * dir)), 0.5 * fac);
          break;
        }
      }

      // Shockwave: a thin ring races inward from the edge on every beat and fades out.
      if (beating && since < 650 && depth > 0.05 && r.mode !== "bars") {
        const ph = since / 650;
        const d = r.width + ph * Math.min(spread * 1.3, Math.min(W, H) * 0.22);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.pow(1 - ph, 2) * 0.75 * depth;
        ctx.strokeStyle = css(mix(colorAt(pal, pal.length > 1 ? (beatIdx % pal.length) / pal.length : 0), [255, 255, 255], 0.35));
        ctx.lineWidth = 2 + (1 - ph) * 4;
        ctx.beginPath();
        rr(d, d, W - 2 * d, H - 2 * d, Math.max(0, R - d * 0.6));
        ctx.stroke();
        ctx.restore();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <motion.div
      className="rgb-root"
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: rgb.brightness / 100 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.6, ease: "easeInOut" }}
    >
      <canvas ref={ref} className="rgb-canvas" />
    </motion.div>
  );
}
