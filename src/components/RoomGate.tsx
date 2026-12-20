"use client";

import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { Room } from "./Room";

/**
 * Asks for a display name first. The click doubles as the user gesture that
 * browsers require before audio is allowed to play.
 */
export function RoomGate({ roomId }: { roomId: string }) {
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    let id = "";
    try {
      id = localStorage.getItem("musicsync-client") ?? "";
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("musicsync-client", id);
      }
      setName(localStorage.getItem("musicsync-name") ?? "");
    } catch {
      id = crypto.randomUUID();
    }
    setClientId(id);
  }, []);

  if (entered && clientId) return <Room roomId={roomId} clientId={clientId} name={name.trim() || "guest"} />;

  return (
    <div className="center">
      <form
        className="glass card"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            localStorage.setItem("musicsync-name", name.trim());
          } catch {
            /* storage unavailable */
          }
          setEntered(true);
        }}
      >
        <Logo size={40} />
        <h1>Join room {roomId}</h1>
        <p className="muted">Pick a name, then tap to start listening in sync.</p>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={24}
          autoFocus
        />
        <button className="btn wide" disabled={!clientId}>
          Start listening
        </button>
      </form>
    </div>
  );
}
