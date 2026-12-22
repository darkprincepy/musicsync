"use client";

import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import { motion } from "framer-motion";
import type { SearchItem, Source } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";

const SOURCES = [
  { id: "youtube" as Source, label: "YouTube" },
  { id: "spotify" as Source, label: "Spotify" },
];

const SUGGEST_DELAY = 90; // ms after the last keystroke
const LINK = /(youtu\.be\/|youtube\.com\/|open\.spotify\.com\/)/;

// Module-level caches: going back to a query you already typed is instant.
const suggestCache = new Map<string, string[]>();

export function SearchPanel({ send }: { send: Send }) {
  const [source, setSource] = useState<Source>("youtube");
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const suggestCtrl = useRef<AbortController | null>(null);

  // Type-ahead suggestions: free (no YouTube quota), so they update on every keystroke.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 1 || LINK.test(text)) {
      setSuggestions([]);
      return;
    }
    const key = text.toLowerCase();
    const hit = suggestCache.get(key);
    if (hit) {
      setSuggestions(hit);
      return;
    }
    const t = setTimeout(async () => {
      suggestCtrl.current?.abort();
      const ctrl = new AbortController();
      suggestCtrl.current = ctrl;
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(text)}`, { signal: ctrl.signal });
        const data = (await res.json()) as { items: string[] };
        suggestCache.set(key, data.items);
        if (!ctrl.signal.aborted) setSuggestions(data.items);
      } catch {
        /* suggestions are optional */
      }
    }, SUGGEST_DELAY);
    return () => clearTimeout(t);
  }, [q]);

  /** Finds the best match for the text or link and adds it straight to the queue. */
  async function addBest(text: string) {
    const query = text.trim();
    if (query.length < 2 || busy) return;
    setBusy(true);
    setFocused(false);
    setNote("");
    try {
      const res = await fetch(`/api/search?source=${source}&q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      const item = (data.items as SearchItem[])[0];
      if (!item) throw new Error("No song found");
      const result = await send({ type: "add", item });
      if (!result.ok) throw new Error(result.error ?? "Could not add");
      setNote(`Added: ${item.title}`);
      setQ("");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void addBest(q);
  }

  const showSuggestions = focused && suggestions.length > 0 && q.trim().length > 0;

  return (
    <div className="panel">
      <GlassNav
        variant="seg"
        items={SOURCES}
        value={source}
        onChange={setSource}
        label="Music source"
      />

      <form onSubmit={submit} className="search-row" autoComplete="off">
        <div className="search-box">
          <span className="search-ico">
            <Icon name="search" size={16} />
          </span>
          <input
            className="input with-ico"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 120)}
            placeholder={source === "youtube" ? "Song, artist or YouTube link" : "Song, artist or Spotify link"}
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {q && (
            <button
              type="button"
              className="clear-btn"
              aria-label="Clear"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQ("")}
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        <button className="btn" disabled={busy}>
          {busy ? <span className="spin" /> : "Add"}
        </button>
      </form>

      {showSuggestions && (
        <ul className="suggest" role="listbox">
          {suggestions.slice(0, 6).map((s) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void addBest(s)}
              >
                <Icon name="search" size={14} />
                <span>{s}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {note && (
        <motion.p key={note} className="note" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          {note}
        </motion.p>
      )}
      {!q.trim() && <p className="empty small">Type a song and tap a suggestion to add it.</p>}
    </div>
  );
}
