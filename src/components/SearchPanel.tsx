"use client";

import { useEffect, useRef, useState } from "react";
import type { Send } from "@/lib/useRoom";
import type { SearchItem, Source } from "@/lib/types";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { fmt } from "./NowPlaying";

const SOURCES = [
  { id: "youtube" as Source, label: "YouTube" },
  { id: "spotify" as Source, label: "Spotify" },
];

const SUGGEST_DELAY = 90; // ms after the last keystroke
const RESULTS_DELAY = 380; // ms after the last keystroke
const LINK = /(youtu\.be\/|youtube\.com\/|open\.spotify\.com\/)/;

// Module-level caches: going back to a query you already typed is instant.
const suggestCache = new Map<string, string[]>();
const resultCache = new Map<string, SearchItem[]>();

export function SearchPanel({ send }: { send: Send }) {
  const [source, setSource] = useState<Source>("youtube");
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  const searchCtrl = useRef<AbortController | null>(null);
  const suggestCtrl = useRef<AbortController | null>(null);
  const lastRun = useRef("");

  async function runSearch(query: string, src: Source, force = false) {
    const text = query.trim();
    if (text.length < 2) return;
    const key = `${src}:${text.toLowerCase()}`;
    if (!force && lastRun.current === key) return;
    lastRun.current = key;
    searchCtrl.current?.abort();

    const cached = resultCache.get(key);
    if (cached) {
      setItems(cached);
      setError(cached.length === 0 ? "No results" : "");
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    searchCtrl.current = ctrl;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/search?source=${src}&q=${encodeURIComponent(text)}`, { signal: ctrl.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Search failed");
      const list = data.items as SearchItem[];
      resultCache.set(key, list);
      setItems(list);
      if (list.length === 0) setError("No results");
    } catch (err) {
      if (ctrl.signal.aborted) return; // a newer keystroke replaced this search
      lastRun.current = "";
      setItems([]);
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      if (searchCtrl.current === ctrl) setLoading(false);
    }
  }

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

  // Live results: search a moment after typing stops, no button press needed.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      searchCtrl.current?.abort();
      lastRun.current = "";
      setItems([]);
      setError("");
      setLoading(false);
      return;
    }
    const wait = LINK.test(text) ? 0 : RESULTS_DELAY;
    const t = setTimeout(() => void runSearch(text, source), wait);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, source]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setFocused(false);
    void runSearch(q, source, true);
  }

  function pickSuggestion(text: string) {
    setQ(text);
    setFocused(false);
    void runSearch(text, source, true);
  }

  async function add(item: SearchItem) {
    const key = `${item.source}:${item.id}`;
    setAdding(key);
    const result = await send({ type: "add", item });
    setAdding(null);
    if (result.ok) setAdded((a) => ({ ...a, [key]: true }));
    else setError(result.error ?? "Could not add");
  }

  const showSuggestions = focused && suggestions.length > 0 && q.trim().length > 0;

  return (
    <div className="panel">
      <GlassNav
        variant="seg"
        items={SOURCES}
        value={source}
        onChange={(s) => {
          setSource(s);
          setItems([]);
          setError("");
          lastRun.current = "";
        }}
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
        <button className="btn" disabled={loading && !items.length}>
          {loading ? <span className="spin" /> : "Search"}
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
                onClick={() => pickSuggestion(s)}
              >
                <Icon name="search" size={14} />
                <span>{s}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="note">{error}</p>}
      {source === "spotify" && (
        <p className="hint">Spotify tracks are matched to the closest YouTube version for playback.</p>
      )}
      {!q.trim() && !items.length && <p className="empty small">Start typing, songs show up as you type.</p>}

      <ul className={`list ${loading && items.length ? "stale" : ""}`}>
        {items.map((item) => {
          const key = `${item.source}:${item.id}`;
          return (
            <li key={key} className="row">
              {item.thumb ? <img src={item.thumb} alt="" className="thumb" loading="lazy" /> : <div className="thumb" />}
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
