"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface NavItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: number | string;
}

interface Props<T extends string> {
  items: NavItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** "nav" = big icon + label tabs, "seg" = compact text segments */
  variant?: "nav" | "seg";
  className?: string;
  disabled?: boolean;
  label?: string;
}

/** Chromium (not iOS) can run SVG filters as backdrop-filter, which is what gives the real refraction. */
function supportsRefraction(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return false;
  return /Chrome\/|Chromium\/|Edg\//.test(ua);
}

/**
 * Displacement map for the lens: neutral grey in the middle, strong red/blue
 * ramps at the edges, so only the rim of the lens bends what is behind it.
 */
function lensMap(w: number, h: number): string {
  const r = h / 2;
  const bd = Math.max(2, Math.round(h * 0.14));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs>` +
    `<linearGradient id="r" x1="100%" y1="0%" x2="0%" y2="0%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="red"/></linearGradient>` +
    `<linearGradient id="b" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="blue"/></linearGradient>` +
    `</defs>` +
    `<rect width="${w}" height="${h}" fill="black"/>` +
    `<rect width="${w}" height="${h}" rx="${r}" fill="url(#r)"/>` +
    `<rect width="${w}" height="${h}" rx="${r}" fill="url(#b)" style="mix-blend-mode:difference"/>` +
    `<rect x="${bd}" y="${bd}" width="${w - bd * 2}" height="${h - bd * 2}" rx="${Math.max(1, r - bd)}" fill="hsl(0 0% 50% / .93)" style="filter:blur(${Math.round(h * 0.2)}px)"/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Liquid-glass tab bar: a frosted pill with a glass "lens" that slides (and can
 * be dragged) between items, bending whatever sits under it.
 */
export function GlassNav<T extends string>({
  items,
  value,
  onChange,
  variant = "nav",
  className = "",
  disabled,
  label,
}: Props<T>) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [geom, setGeom] = useState({ x: 0, w: 0, h: 0 });
  const [pressed, setPressed] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null);
  const [refract, setRefract] = useState(false);
  const [ready, setReady] = useState(false);

  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  );

  useEffect(() => setRefract(supportsRefraction()), []);

  const measure = useCallback(() => {
    const el = btnRefs.current[activeIndex];
    if (!el || el.offsetWidth === 0) return;
    setGeom((g) =>
      g.x === el.offsetLeft && g.w === el.offsetWidth && g.h === el.offsetHeight
        ? g
        : { x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight },
    );
  }, [activeIndex]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items.length]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    const t = setTimeout(() => setReady(true), 60); // no slide-in animation on first paint
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [measure]);

  /** Index of the item whose centre is closest to an x position inside the bar. */
  function nearest(x: number): number {
    let best = 0;
    let bestDist = Infinity;
    btnRefs.current.forEach((b, i) => {
      if (!b) return;
      const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - x);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  function localX(e: React.PointerEvent): number {
    const rect = rootRef.current!.getBoundingClientRect();
    return e.clientX - rect.left;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (disabled || e.button > 0) return;
    rootRef.current?.setPointerCapture(e.pointerId);
    setPressed(true);
    setDragX(localX(e) - geom.w / 2);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!pressed) return;
    const root = rootRef.current!;
    const x = Math.min(root.clientWidth - geom.w, Math.max(0, localX(e) - geom.w / 2));
    setDragX(x);
  }
  function onPointerUp(e: React.PointerEvent) {
    if (!pressed) return;
    setPressed(false);
    const idx = nearest(localX(e));
    setDragX(null);
    const id = items[idx]?.id;
    if (id && id !== value) onChange(id);
  }
  function onPointerCancel() {
    setPressed(false);
    setDragX(null);
  }

  const lensX = dragX ?? geom.x;
  const lensId = `lens-${uid}-${geom.w}x${geom.h}`;
  const scale = Math.max(8, Math.min(20, geom.h * 0.36));
  const useSvg = refract && geom.w > 0 && geom.h > 0;
  const lensStyle: React.CSSProperties = {
    width: geom.w,
    height: geom.h,
    ...(useSvg ? { backdropFilter: `url(#${lensId}) saturate(1.25)`, WebkitBackdropFilter: `url(#${lensId}) saturate(1.25)` } : null),
  };

  return (
    <div
      ref={rootRef}
      className={`gnav gnav-${variant} ${pressed ? "is-pressed" : ""} ${ready ? "is-ready" : ""} ${disabled ? "is-disabled" : ""} ${className}`}
      role="tablist"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {items.map((item, i) => {
        const dragIndex = dragX !== null ? nearest(dragX + geom.w / 2) : activeIndex;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={item.id === value}
            disabled={disabled}
            className={`gnav-item ${i === dragIndex ? "on" : ""}`}
            onClick={(e) => {
              // Pointer taps are handled on the bar; this covers keyboard activation.
              if (e.detail === 0 && item.id !== value) onChange(item.id);
            }}
          >
            {item.icon && <span className="gnav-icon">{item.icon}</span>}
            <span className="gnav-label">
              {item.label}
              {item.badge !== undefined && item.badge !== 0 && <span className="gnav-badge">{item.badge}</span>}
            </span>
          </button>
        );
      })}

      {geom.w > 0 && (
        <motion.div
          className="gnav-lens"
          style={lensStyle}
          aria-hidden
          initial={false}
          animate={{ x: lensX, scaleX: pressed ? 1.16 : 1, scaleY: pressed ? 1.12 : 1 }}
          // Springs give the liquid feel: it overshoots a little and settles. While dragging it follows the finger tightly.
          transition={
            dragX !== null
              ? { type: "spring", stiffness: 900, damping: 55, mass: 0.5 }
              : { type: "spring", stiffness: 380, damping: 26, mass: 0.8 }
          }
        />
      )}

      {useSvg && (
        <svg key={lensId} className="gnav-defs" width="0" height="0" aria-hidden focusable="false">
          <defs>
            <filter id={lensId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={lensMap(geom.w, geom.h)} x="0" y="0" width={geom.w} height={geom.h} result="map" preserveAspectRatio="none" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="B" result="dr" />
              <feColorMatrix in="dr" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={scale * 1.08} xChannelSelector="R" yChannelSelector="B" result="dg" />
              <feColorMatrix in="dg" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
              <feDisplacementMap in="SourceGraphic" in2="map" scale={scale * 1.16} xChannelSelector="R" yChannelSelector="B" result="db" />
              <feColorMatrix in="db" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
              <feBlend in="r" in2="g" mode="screen" result="rg" />
              <feBlend in="rg" in2="b" mode="screen" />
            </filter>
          </defs>
        </svg>
      )}
    </div>
  );
}
