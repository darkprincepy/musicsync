"use client";

import { useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { SearchItem, Source } from "@/lib/types";
import { fmt } from "./NowPlaying";

export function SearchPanel({ send }: { send: Send }) {
  const [source, setSource] = useState<Source>("youtube");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/search?source=${source}&q=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setItems(data.items as SearchItem[]);
      if ((data.items as SearchItem[]).length === 0) setError("No results");
    } catch (err) {
      setItems([]);
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  async function add(item: SearchItem) {
    const key = `${item.source}:${item.id}`;
    setAdding(key);
    const result = await send({ type: "add", item });
    setAdding(null);
    if (result.ok) setAdded((a) => ({ ...a, [key]: true }));
    else setError(result.error ?? "Could not add");
  }

  return (
    <div className="panel">
      <div className="seg" role="radiogroup" aria-label="Music source">
        {(["youtube", "spotify"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={source === s}
            className={source === s ? "on" : ""}
            onClick={() => {
              setSource(s);
              setItems([]);
              setError("");
            }}
          >
            {s === "youtube" ? "YouTube" : "Spotify"}
          </button>
        ))}
      </div>

      <form onSubmit={search} className="search-row">
        <input
          className="input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={source === "youtube" ? "Song, artist or YouTube link" : "Song, artist or Spotify link"}
        />
        <button className="btn" disabled={loading}>
          {loading ? "…" : "Search"}
        </button>
      </form>

      {error && <p className="note">{error}</p>}
      {source === "spotify" && (
        <p className="hint">Spotify tracks are matched to the closest YouTube version for playback.</p>
      )}

      <ul className="list">
        {items.map((item) => {
          const key = `${item.source}:${item.id}`;
          return (
            <li key={key} className="row">
              {item.thumb ? <img src={item.thumb} alt="" className="thumb" /> : <div className="thumb" />}
              <div className="grow">
                <div className="row-title">{item.title}</div>
                <div className="row-sub">
                  {item.artist} · {fmt(item.durationMs)}
                </div>
              </div>
              <button className="btn small" disabled={adding === key} onClick={() => void add(item)}>
                {added[key] ? "Added" : adding === key ? "…" : "Add"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
