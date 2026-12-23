"use client";

import { AnimatePresence, motion } from "framer-motion";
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
        <AnimatePresence initial={false}>
        {state.queue.map((t, i) => (
          <motion.li
            key={t.qid}
            layout="position"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
            transition={{ type: "spring", stiffness: 500, damping: 36 }}
            className={`row ${i === state.index ? "current" : ""}`}
          >
            <button className="row-main" disabled={!canControl} onClick={() => void send({ type: "select", index: i })}>
              {t.thumb ? <img src={t.thumb} alt="" className="thumb" /> : <div className="thumb" />}
              <div className="grow">
                <div className="row-title">{t.title}</div>
                <div className="row-sub">
                  {t.artist} · {fmt(t.durationMs)} · {t.addedBy}
                </div>
              </div>
            </button>
            <motion.button
              className="icon-btn"
              whileTap={{ scale: 0.8 }}
              disabled={!canControl}
              onClick={() => void send({ type: "remove", qid: t.qid })}
              aria-label={`Remove ${t.title}`}
            >
              ✕
            </motion.button>
          </motion.li>
        ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
