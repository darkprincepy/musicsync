"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/Logo";

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not create a room");
      router.push(`/room/${data.roomId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create a room");
      setBusy(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    if (/^\d{6}$/.test(code)) router.push(`/room/${code}`);
    else setError("Enter the 6-digit room code");
  }

  return (
    <div className="center">
      <div className="glass card hero">
        <Logo size={48} />
        <h1>MusicSync</h1>
        <p className="muted">Listen together. One song, every device, in sync. Search YouTube and Spotify.</p>

        <button className="btn wide" onClick={create} disabled={busy}>
          {busy ? "Creating…" : "Create a room"}
        </button>

        <div className="divider">
          <span>or join one</span>
        </div>

        <form onSubmit={join} className="search-row">
          <input
            className="input"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ""));
              setError("");
            }}
            placeholder="6-digit code"
          />
          <button className="btn ghost">Join</button>
        </form>
        {error && <p className="note">{error}</p>}
      </div>
    </div>
  );
}
