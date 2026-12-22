"use client";

import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { Room } from "./Room";

const ADJ = ["precious", "brave", "calm", "swift", "lucky", "mellow", "sunny", "cosmic", "groovy", "jolly", "silent", "witty", "fuzzy", "neon", "royal", "happy"];
const ANIMAL = ["elk", "fox", "owl", "panda", "tiger", "otter", "koala", "falcon", "lynx", "heron", "bison", "gecko", "whale", "moose", "raven", "yak"];
const randomName = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]}-${ANIMAL[Math.floor(Math.random() * ANIMAL.length)]}`;

/**
 * Asks for a display name first. The click doubles as the user gesture that
 * browsers require before audio is allowed to play.
 */
export function RoomGate({ roomId }: { roomId: string }) {
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const [entered, setEntered] = useState(false);

  const [returning, setReturning] = useState(false);

  useEffect(() => {
    let id = "";
    try {
      id = localStorage.getItem("musicsync-client") ?? "";
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem("musicsync-client", id);
      }
      const saved = localStorage.getItem("musicsync-name");
      setName(saved || randomName());
      setReturning(!!saved);
      // Came here by tapping inside the app: audio is already allowed, so go straight in.
      if (saved && navigator.userActivation?.hasBeenActive) setEntered(true);
    } catch {
      id = crypto.randomUUID();
      setName(randomName());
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
        <p className="muted">{returning ? `Welcome back, ${name}.` : "Pick a name, then tap to start listening in sync."}</p>
        {!returning && <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={24}
          autoFocus
        />}
        <button className="btn wide" disabled={!clientId}>
          Start listening
        </button>
      </form>
    </div>
  );
}
