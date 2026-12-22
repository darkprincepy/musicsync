"use client";

import { useEffect, useMemo, useState } from "react";
import { qrMatrix } from "@/lib/qr";
import { Icon } from "./Icons";

export function QrModal({ url, roomId, onClose }: { url: string; roomId: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const matrix = useMemo(() => {
    try {
      return qrMatrix(url);
    } catch {
      return null;
    }
  }, [url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // One path for all dark modules keeps the SVG tiny and crisp at any size.
  let d = "";
  if (matrix) matrix.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x} ${y}h1v1h-1z`)));
  const n = matrix?.length ?? 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal glass" role="dialog" aria-label={`Join room ${roomId}`} onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn modal-x" onClick={onClose} aria-label="Close">
          <Icon name="x" size={18} />
        </button>
        <h2>Join room {roomId}</h2>
        <p className="muted small-text">Scan with a phone camera to open this room.</p>
        {matrix ? (
          <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" role="img" aria-label="QR code">
            <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" rx="1.2" />
            <path d={d} fill="#000" />
          </svg>
        ) : (
          <p className="note">Could not draw the QR code, copy the link instead.</p>
        )}
        <button className="btn ghost wide" onClick={copy}>
          <Icon name={copied ? "check" : "copy"} size={16} />
          &nbsp;{copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
    </div>
  );
}
