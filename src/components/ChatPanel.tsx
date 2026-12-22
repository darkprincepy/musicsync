"use client";

import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { RoomState } from "@/lib/types";

export function ChatPanel({ state, send, clientId }: { state: RoomState; send: Send; clientId: string }) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.chat.length]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    void send({ type: "chat", text: value });
  }

  return (
    <div className="panel chat">
      <div className="messages" ref={listRef}>
        {state.chat.length === 0 && <p className="empty">No messages yet. Say hi.</p>}
        {state.chat.map((m) => (
          <div key={m.id} className={`msg ${m.clientId === clientId ? "mine" : ""}`}>
            <span className="who">{m.name}</span>
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="search-row">
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message the room"
          maxLength={500}
        />
        <button className="btn">Send</button>
      </form>
    </div>
  );
}
