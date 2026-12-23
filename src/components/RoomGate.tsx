"use client";

import { useCallback, useEffect, useState } from "react";
import { Room } from "./Room";

const ADJ = ["precious", "brave", "calm", "swift", "lucky", "mellow", "sunny", "cosmic", "groovy", "jolly", "silent", "witty", "fuzzy", "neon", "royal", "happy"];
const ANIMAL = ["elk", "fox", "owl", "panda", "tiger", "otter", "koala", "falcon", "lynx", "heron", "bison", "gecko", "whale", "moose", "raven", "yak"];
const randomName = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]}-${ANIMAL[Math.floor(Math.random() * ANIMAL.length)]}`;

function stored(key: string, make: () => string): string {
  try {
    let v = localStorage.getItem(key);
    if (!v) {
      v = make();
      localStorage.setItem(key, v);
    }
    return v;
  } catch {
    return make();
  }
}

/**
 * Joins straight away: the device id and a friendly name (like "calm-otter") are created once and
 * remembered, so nobody types a name again. The name can be changed in the Session tab.
 */
export function RoomGate({ roomId }: { roomId: string }) {
  const [ids, setIds] = useState<{ clientId: string; name: string } | null>(null);

  useEffect(() => {
    setIds({
      clientId: stored("musicsync-client", () => crypto.randomUUID()),
      name: stored("musicsync-name", randomName),
    });
  }, []);

  const rename = useCallback((next: string) => {
    const clean = next.trim().slice(0, 24);
    if (!clean) return;
    try {
      localStorage.setItem("musicsync-name", clean);
    } catch {
      /* storage unavailable */
    }
    setIds((cur) => (cur ? { ...cur, name: clean } : cur));
  }, []);

  if (!ids) {
    return (
      <div className="center">
        <p className="muted">Joining room {roomId}…</p>
      </div>
    );
  }
  return <Room roomId={roomId} clientId={ids.clientId} name={ids.name} onRename={rename} />;
}
