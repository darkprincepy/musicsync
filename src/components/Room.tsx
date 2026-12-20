"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useRoom } from "@/lib/useRoom";
import { ChatPanel } from "./ChatPanel";
import { Logo } from "./Logo";
import { NowPlaying } from "./NowPlaying";
import { PeoplePanel } from "./PeoplePanel";
import { Player } from "./Player";
import { QueuePanel } from "./QueuePanel";
import { SearchPanel } from "./SearchPanel";

type Tab = "search" | "queue" | "chat" | "people";
const TABS: { id: Tab; label: string }[] = [
  { id: "search", label: "Search" },
  { id: "queue", label: "Queue" },
  { id: "chat", label: "Chat" },
  { id: "people", label: "People" },
];

export function Room({ roomId, clientId, name }: { roomId: string; clientId: string; name: string }) {
  const { state, error, clockReady, serverNow, send } = useRoom(roomId, clientId, name);
  const [tab, setTab] = useState<Tab>("search");
  const [volume, setVolume] = useState(80);
  const [copied, setCopied] = useState(false);

  const onEnded = useCallback(
    (qid: string) => {
      void send({ type: "ended", qid });
    },
    [send],
  );

  function copyLink() {
    try {
      void navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  if (error) {
    return (
      <div className="center">
        <div className="glass card">
          <h2>{error}</h2>
          <Link href="/" className="btn">
            Back home
          </Link>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="center">
        <p className="muted">Joining room {roomId}…</p>
      </div>
    );
  }

  const track = state.index >= 0 ? (state.queue[state.index] ?? null) : null;
  const people = Object.keys(state.members).length;

  return (
    <div className="shell">
      <header className="bar glass">
        <Link href="/" className="brand">
          <Logo />
          <span>MusicSync</span>
        </Link>
        <button className="code" onClick={copyLink} title="Copy invite link">
          Room {roomId} · {copied ? "link copied" : "copy link"}
        </button>
        <span className="muted small-text">
          {people} listening{clockReady ? "" : " · syncing clock…"}
        </span>
      </header>

      <main className="grid">
        <section className="stage glass">
          <div className="video">
            <Player track={track} playback={state.playback} serverNow={serverNow} onEnded={onEnded} volume={volume} />
            {!track && <div className="video-empty">Add a song to start</div>}
          </div>
          <NowPlaying state={state} serverNow={serverNow} send={send} volume={volume} setVolume={setVolume} />
        </section>

        <aside className="side glass">
          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? "on" : ""}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.id === "queue" && state.queue.length > 0 ? ` (${state.queue.length})` : ""}
              </button>
            ))}
          </nav>
          {tab === "search" && <SearchPanel send={send} />}
          {tab === "queue" && <QueuePanel state={state} send={send} />}
          {tab === "chat" && <ChatPanel state={state} send={send} clientId={clientId} />}
          {tab === "people" && <PeoplePanel state={state} clientId={clientId} />}
        </aside>
      </main>
    </div>
  );
}
