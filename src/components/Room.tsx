"use client";

import { MotionConfig, motion } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gainAt, sourceAt } from "@/lib/spatial";
import { useRoom } from "@/lib/useRoom";
import { ChatPanel } from "./ChatPanel";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { Logo } from "./Logo";
import { NowPlaying } from "./NowPlaying";
import { Player } from "./Player";
import { RgbFx } from "./RgbFx";
import { ThemeButton } from "./ThemeButton";
import { QueuePanel } from "./QueuePanel";
import { SearchPanel } from "./SearchPanel";
import { SessionPanel } from "./SessionPanel";
import { SpatialPanel } from "./SpatialPanel";

type Tab = "session" | "music" | "fun";
type MusicTab = "search" | "queue";
type FunTab = "chat" | "spatial";

function load<T>(key: string, fallback: T, parse: (raw: string) => T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : parse(raw);
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export function Room({ roomId, clientId, name }: { roomId: string; clientId: string; name: string }) {
  const { state, error, clock, clockReady, serverNow, send } = useRoom(roomId, clientId, name);
  const [tab, setTab] = useState<Tab>("music");
  const [musicTab, setMusicTab] = useState<MusicTab>("search");
  const [funTab, setFunTab] = useState<FunTab>("chat");
  const [copied, setCopied] = useState(false);

  // Per-device settings, remembered between visits.
  const [localVol, setLocalVol] = useState(() => load("musicsync-vol", 80, (r) => Math.min(100, Math.max(0, Number(r) || 0))));
  const [volSync, setVolSync] = useState(() => load("musicsync-volsync", true, (r) => r !== "0"));
  const [nudge, setNudgeState] = useState(() => load("musicsync-nudge", 0, (r) => Number(r) || 0));
  const setNudge = useCallback((v: number) => {
    setNudgeState(v);
    save("musicsync-nudge", String(v));
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;

  // ---- Volume: room-wide (synced) or per device, with instant feedback while dragging
  const [pendingVol, setPendingVol] = useState<number | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastVolSend = useRef(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const isAdmin = !!state && state.admins.includes(clientId);
  const canControl = !state || state.perm === "everyone" || isAdmin;
  const roomVol = state?.globalVolume ?? 100;
  const baseVolume = volSync ? (pendingVol ?? roomVol) : localVol;

  const setBaseVolume = useCallback(
    (v: number) => {
      if (!volSync) {
        setLocalVol(v);
        save("musicsync-vol", String(v));
        return;
      }
      setPendingVol(v);
      clearTimeout(pendingTimer.current);
      pendingTimer.current = setTimeout(() => setPendingVol(null), 1500);
      const push = () => {
        lastVolSend.current = Date.now();
        void send({ type: "gvol", value: v });
      };
      clearTimeout(sendTimer.current);
      if (Date.now() - lastVolSend.current > 150) push();
      else sendTimer.current = setTimeout(push, 150);
    },
    [volSync, send],
  );
  const changeVolSync = useCallback((on: boolean) => {
    setVolSync(on);
    save("musicsync-volsync", on ? "1" : "0");
  }, []);

  // ---- Spatial audio: this device's loudness depends on where the source is right now
  const [spatialGain, setSpatialGain] = useState(1);
  useEffect(() => {
    const iv = setInterval(() => {
      const s = stateRef.current;
      if (!s || !s.spatial.on) {
        setSpatialGain((g) => (g === 1 ? g : 1));
        return;
      }
      const me = s.members[clientId];
      const src = sourceAt(s.spatial, serverNow());
      const g = gainAt(me?.x ?? 0.5, me?.y ?? 0.5, src.x, src.y);
      setSpatialGain((prev) => (Math.abs(prev - g) < 0.01 ? prev : g));
    }, 100);
    return () => clearInterval(iv);
  }, [clientId, serverNow]);
  const playerVolume = baseVolume * spatialGain;

  // ---- Ending tracks
  const reported = useRef<Record<string, number>>({});
  const onEnded = useCallback(
    (qid: string) => {
      void send({ type: "ended", qid });
    },
    [send],
  );
  const onPlayerError = useCallback(
    (qid: string) => {
      // This video cannot be played here (removed, not embeddable...): skip it for the room.
      if (reported.current[`err:${qid}`]) return;
      reported.current[`err:${qid}`] = Date.now();
      void send({ type: "ended", qid, force: true });
    },
    [send],
  );

  // Watchdog: if a track has been "playing" past its end (nobody reported it, e.g. every
  // device was closed), finish it so the room never shows a position like 1470:03.
  useEffect(() => {
    const iv = setInterval(() => {
      const s = stateRef.current;
      if (!s || s.index < 0 || !s.playback.playing) return;
      const t = s.queue[s.index];
      if (!t || t.durationMs <= 0) return;
      const now = serverNow();
      const pos = s.playback.positionMs + Math.max(0, now - s.playback.anchorMs);
      if (pos < t.durationMs + 4000) return;
      const last = reported.current[t.qid] ?? 0;
      if (Date.now() - last < 8000) return;
      reported.current[t.qid] = Date.now();
      void send({ type: "ended", qid: t.qid });
    }, 1000);
    return () => clearInterval(iv);
  }, [send, serverNow]);

  function copyLink() {
    try {
      void navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  const mainItems = useMemo(
    () => [
      { id: "session" as Tab, label: "Session", icon: <Icon name="session" size={22} /> },
      { id: "music" as Tab, label: "Music", icon: <Icon name="music" size={22} /> },
      { id: "fun" as Tab, label: "Fun", icon: <Icon name="fun" size={22} /> },
    ],
    [],
  );
  const queueLen = state?.queue.length ?? 0;
  const musicItems = useMemo(
    () => [
      { id: "search" as MusicTab, label: "Search", icon: <Icon name="search" size={16} /> },
      { id: "queue" as MusicTab, label: "Queue", icon: <Icon name="queue" size={16} />, badge: queueLen || undefined },
    ],
    [queueLen],
  );
  const funItems = useMemo(
    () => [
      { id: "chat" as FunTab, label: "Chat", icon: <Icon name="chat" size={16} /> },
      { id: "spatial" as FunTab, label: "Spatial", icon: <Icon name="spatial" size={16} /> },
    ],
    [],
  );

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
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 420, damping: 32 }}>
    <div className="shell">
      <header className="bar glass">
        <Link href="/" className="brand">
          {isAdmin ? (
            <span className="crown-lit" title="You are an admin">
              <Icon name="crown" size={18} />
            </span>
          ) : (
            <Logo />
          )}
          <span>MusicSync</span>
        </Link>
        <button className="code" onClick={copyLink} title="Copy invite link">
          # {roomId} · {copied ? "link copied" : "copy link"}
        </button>
        <span className="muted small-text people-count">
          <Icon name="users" size={14} /> {people} {people === 1 ? "user" : "users"}
          {clockReady ? "" : " · syncing…"}
        </span>
        <span className="bar-actions">
          <RgbFx rgb={state.rgb} playing={state.playback.playing} send={send} />
          <ThemeButton />
        </span>
      </header>

      <main className="grid">
        <section className="stage surface">
          <div className="video">
            <Player
              track={track}
              playback={state.playback}
              serverNow={serverNow}
              onEnded={onEnded}
              onError={onPlayerError}
              volume={playerVolume}
              nudgeMs={nudge}
            />
            {!track && <div className="video-empty">Add a song to start</div>}
          </div>
          <NowPlaying
            state={state}
            serverNow={serverNow}
            send={send}
            canControl={canControl}
            volume={baseVolume}
            setVolume={setBaseVolume}
            volumeLocked={volSync && !canControl}
          />
        </section>

        <aside className="side surface">
          <div className="only-desktop side-nav">
            <GlassNav items={mainItems} value={tab} onChange={setTab} label="Sections" />
          </div>

          <motion.div key={`${tab}-${musicTab}-${funTab}`} className="tab-body" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {tab === "session" && (
            <SessionPanel
              state={state}
              roomId={roomId}
              clientId={clientId}
              clock={clock}
              serverNow={serverNow}
              send={send}
              isAdmin={isAdmin}
              canControl={canControl}
              volSync={volSync}
              setVolSync={changeVolSync}
              baseVolume={baseVolume}
              setBaseVolume={setBaseVolume}
              nudge={nudge}
              setNudge={setNudge}
            />
          )}

          {tab === "music" && (
            <>
              <div className="sub-nav">
                <GlassNav variant="seg" items={musicItems} value={musicTab} onChange={setMusicTab} label="Music" />
              </div>
              {musicTab === "search" ? (
                <SearchPanel send={send} />
              ) : (
                <QueuePanel state={state} send={send} canControl={canControl} />
              )}
            </>
          )}

          {tab === "fun" && (
            <>
              <div className="sub-nav">
                <GlassNav variant="seg" items={funItems} value={funTab} onChange={setFunTab} label="Fun" />
              </div>
              {funTab === "chat" ? (
                <ChatPanel state={state} send={send} clientId={clientId} />
              ) : (
                <SpatialPanel state={state} clientId={clientId} serverNow={serverNow} send={send} canControl={canControl} />
              )}
            </>
          )}
          </motion.div>
        </aside>
      </main>

      {/* Phones: the same navigation floats at the bottom, like a system tab bar. */}
      <div className="only-mobile float-nav">
        <GlassNav items={mainItems} value={tab} onChange={setTab} label="Sections" />
      </div>
    </div>
    </MotionConfig>
  );
}
