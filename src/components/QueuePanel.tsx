"use client";

import type { Send } from "@/lib/useRoom";
import type { RoomState } from "@/lib/types";
import { fmt } from "./NowPlaying";

export function QueuePanel({ state, send, canControl }: { state: RoomState; send: Send; canControl: boolean }) {
  if (state.queue.length === 0) {
    return (
      <div className="panel">
        <p className="empty">The queue is empty. Use Search to add songs.</p>
      </div>
    );
  }
  return (
    <div className="panel">
      <ul className="list">
        {state.queue.map((t, i) => (
          <li key={t.qid} className={`row ${i === state.index ? "current" : ""}`}>
            <button className="row-main" disabled={!canControl} onClick={() => void send({ type: "select", index: i })}>
              {t.thumb ? <img src={t.thumb} alt="" className="thumb" /> : <div className="thumb" />}
              <div className="grow">
                <div className="row-title">{t.title}</div>
                <div className="row-sub">
                  {t.artist} · {fmt(t.durationMs)} · {t.addedBy}
                </div>
              </div>
            </button>
            <button
              className="icon-btn"
              disabled={!canControl}
              onClick={() => void send({ type: "remove", qid: t.qid })}
              aria-label={`Remove ${t.title}`}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
