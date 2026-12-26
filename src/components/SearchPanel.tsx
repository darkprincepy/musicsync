"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { SearchItem, Source } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { fmt } from "./NowPlaying";
import { fileKey, loadLocalFile } from "@/lib/localAudio";

const SOURCES = [
  { id: "youtube" as Source, label: "YouTube" },
  { id: "spotify" as Source, label: "Spotify" },
];

const SUGGEST_DELAY = 70; // ms after the last keystroke
const LINK = /(youtu\.be\/|youtube\.com\/|open\.spotify\.com\/)/;

// Suggestions are cached for the whole visit: going back to a prefix you typed is instant.
const suggestCache = new Map<string, string[]>();

/**
 * Type a word and suggestions appear straight away (free YouTube autocomplete, no API quota).
 * Tapping one adds the best matching song to the queue; only that one tap uses a search.
 */
export function SearchPanel({ send }: { send: Send }) {
  const [source, setSource] = useState<Source>("youtube");
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  /** Full list of video results, shown after the person submits a finished search. */
  const [results, setResults] = useState<{ q: string; items: SearchItem[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [addingId, setAddingId] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const suggestCtrl = useRef<AbortController | null>(null);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(msgTimer.current), []);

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

  function flash(ok: boolean, text: string) {
    setMsg({ ok, text });
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(null), 3500);
  }

  /** Looks up the best match for `text` and puts it in the room's queue. */
  async function addBest(text: string) {
    const query = text.trim();
    if (query.length < 2 || busy) return;
    setBusy(query);
    try {
      const res = await fetch(`/api/search?source=${source}&top=1&q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      const item = (data.items as SearchItem[])[0];
      if (!item) throw new Error("No song found for that");
      const result = await send({ type: "add", item });
      if (!result.ok) throw new Error(result.error ?? "Could not add");
      setDone((d) => ({ ...d, [query]: item.title }));
      flash(true, `Added: ${item.title}`);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  /** A finished search: list the matching videos so one can be picked. */
  async function search(text: string) {
    const query = text.trim();
    if (query.length < 2 || searching) return;
    if (LINK.test(query)) return void addBest(query);
    setSearching(true);
    try {
      const res = await fetch(`/api/search?source=${source}&q=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      setResults({ q: query, items: data.items as SearchItem[] });
    } catch (err) {
      flash(false, err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSearching(false);
    }
  }

  async function addItem(item: SearchItem) {
    if (addingId) return;
    setAddingId(item.id);
    try {
      const result = await send({ type: "add", item });
      if (!result.ok) throw new Error(result.error ?? "Could not add");
      setAddedIds((a) => ({ ...a, [item.id]: true }));
      flash(true, `Added: ${item.title}`);
    } catch (err) {
      flash(false, err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAddingId(null);
    }
  }

  const text = q.trim();
  const isLink = LINK.test(text);
  // First row always lets you add exactly what you typed.
  const rows = text ? [text, ...suggestions.filter((s) => s.toLowerCase() !== text.toLowerCase()).slice(0, 7)] : [];

  return (
    <div className="panel">
      <GlassNav
        variant="seg"
        items={SOURCES}
        value={source}
        onChange={(s) => {
          setSource(s);
          setMsg(null);
        }}
        label="Music source"
      />

      <form
        className="search-row"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          void search(text);
        }}
      >
        <div className="search-box">
          <span className="search-ico">
            <Icon name="search" size={16} />
          </span>
          <input
            className="input with-ico"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setResults(null);
            }}
            placeholder={source === "youtube" ? "Type a song, artist or paste a link" : "Type a song, artist or Spotify link"}
            enterKeyHint="go"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
          />
          {q && (
            <button type="button" className="clear-btn" aria-label="Clear" onClick={() => (setQ(""), setResults(null))}>
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        <motion.button className="btn" disabled={!!busy || searching || text.length < 2} whileTap={{ scale: 0.94 }}>
          {busy === text || searching ? <span className="spin" /> : "Search"}
        </motion.button>
      </form>

      <AnimatePresence>
        {msg && (
          <motion.p
            key={msg.text}
            className={`toast ${msg.ok ? "ok" : "bad"}`}
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: -6, height: 0 }}
          >
            <Icon name={msg.ok ? "check" : "x"} size={14} />
            <span>{msg.text}</span>
          </motion.p>
        )}
      </AnimatePresence>

      {source === "spotify" && <p className="hint">Spotify tracks play from the closest YouTube version.</p>}
      {!text && <p className="empty small">Start typing: suggestions appear with every letter (tap one to add the best match). Press Search to see all videos.</p>}

      {results && (
        <ul className="res-list">
          {results.items.length === 0 && <li className="empty small">No videos found for “{results.q}”.</li>}
          {results.items.map((it, i) => (
            <motion.li
              key={it.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 32, delay: Math.min(i, 8) * 0.03 }}
            >
              <button type="button" className="res-row" disabled={!!addingId} onClick={() => void addItem(it)}>
                <span className="res-thumb">
                  {it.thumb && <img src={it.thumb} alt="" loading="lazy" />}
                  {it.durationMs > 0 && <em>{fmt(it.durationMs)}</em>}
                </span>
                <span className="res-meta">
                  <b>{it.title}</b>
                  <small>{it.artist}</small>
                </span>
                <span className="sug-end">
                  {addingId === it.id ? <span className="spin dark" /> : addedIds[it.id] ? <Icon name="check" size={18} /> : <Icon name="plus" size={18} />}
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      )}

      <label className="local-add">
        <input
          type="file"
          accept="audio/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const lf = await loadLocalFile(f);
              const result = await send({
                type: "add",
                item: { id: fileKey(f), source: "local", title: f.name.replace(/\.[^.]+$/, ""), artist: "Local file", durationMs: Math.round(lf.buffer.duration * 1000), thumb: "" },
              });
              if (!result.ok) throw new Error(result.error ?? "Could not add");
              flash(true, `Added: ${f.name}`);
            } catch (err) {
              flash(false, err instanceof Error ? err.message : "Could not read that audio file");
            }
          }}
        />
        <span>＋ Add an audio file from this device (tightest sync)</span>
      </label>
      <p className="hint">Local files play through WebAudio, so devices stay within ~10-30 ms. Everyone picks the same file once.</p>

      <ul className="suggest-list">
        <AnimatePresence initial={false}>
          {(results ? [] : rows).map((s, i) => (
            <motion.li
              key={s}
              layout="position"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10, transition: { duration: 0.12 } }}
              transition={{ type: "spring", stiffness: 520, damping: 34, delay: Math.min(i, 6) * 0.015 }}
            >
              <button type="button" className="sug-row" disabled={!!busy} onClick={() => void addBest(s)}>
                <span className="sug-ico">
                  <Icon name={i === 0 ? "plus" : "search"} size={15} />
                </span>
                <span className="sug-text">
                  {i === 0 ? (isLink ? "Add this link" : <>Add “{s}”</>) : s}
                </span>
                <span className="sug-end">
                  {busy === s ? <span className="spin dark" /> : done[s] ? <Icon name="check" size={16} /> : null}
                </span>
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
