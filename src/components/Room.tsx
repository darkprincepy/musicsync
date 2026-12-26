"use client";

import { LocalPlayer } from "./LocalPlayer";
import { useKeepAlive } from "@/lib/useKeepAlive";
import { isAdminOf } from "@/lib/reducer";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gainAt, sourceAt } from "@/lib/spatial";
import { useRoom } from "@/lib/useRoom";
import { useTheme } from "@/lib/useTheme";
import { ChatPanel } from "./ChatPanel";
import { GlassNav } from "./GlassNav";
import { Icon } from "./Icons";
import { Logo } from "./Logo";
import { NowPlaying } from "./NowPlaying";
import { Player } from "./Player";
import { QueuePanel } from "./QueuePanel";
import { RgbEdge } from "./RgbEdge";
import { RgbButton, RgbPanel } from "./RgbControls";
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

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <motion.button
      type="button"
      className="icon-btn round"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      whileTap={{ scale: 0.85, rotate: 20 }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          className="theme-ico"
          initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 90, scale: 0.5 }}
          transition={{ duration: 0.18 }}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={19} />
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

const panelMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8, transition: { duration: 0.1 } },
  transition: { type: "spring" as const, stiffness: 500, damping: 38 },
};

export function Room({
  roomId,
  clientId,
  name,
  onRename,
}: {
  roomId: string;
  clientId: string;
  name: string;
  onRename: (name: string) => void;
}) {
  const { state, error, clock, clockReady, serverNow, send } = useRoom(roomId, clientId, name);
  const [tab, setTab] = useState<Tab>("music");
  const [musicTab, setMusicTab] = useState<MusicTab>("search");
  const [funTab, setFunTab] = useState<FunTab>("chat");
  const [copied, setCopied] = useState(false);
  const [rgbOpen, setRgbOpen] = useState(false);
  // Mark the page as "scrolling" so heavy glass refraction pauses while the finger moves (smoother scroll).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const root = document.documentElement;
    const onScroll = () => {
      root.classList.add("scrolling");
      clearTimeout(timer);
      timer = setTimeout(() => root.classList.remove("scrolling"), 140);
    };
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      clearTimeout(timer);
      root.classList.remove("scrolling");
    };
  }, []);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [rgbHere, setRgbHere] = useState(() => load("musicsync-rgb-here", true, (r) => r !== "0"));
  const changeRgbHere = useCallback((v: boolean) => {
    setRgbHere(v);
    save("musicsync-rgb-here", v ? "1" : "0");
  }, []);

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

  const isAdmin = !!state && isAdminOf(state, clientId);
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

  const curTrack = state && state.index >= 0 ? (state.queue[state.index] ?? null) : null;
  useKeepAlive(!!state?.playback.playing && !!curTrack, curTrack?.title ?? "", curTrack?.artist ?? "", curTrack?.thumb || undefined, (play) => {
    if (canControl) void send({ type: play ? "play" : "pause" });
  });

  if (error) {
    const closed = /not found|expired/i.test(error);
    return (
      <MotionConfig reducedMotion="user">
        <div className="center">
          <motion.div
            className="glass card closed-card"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
          >
            <div className="closed-ico" aria-hidden>
              <Icon name="x" size={26} />
            </div>
            <h2>{closed ? "Room closed" : error}</h2>
            {closed && <p className="muted">This room was closed because nobody was in it for an hour (or the code is wrong).</p>}
            <Link href="/" className="btn">
              Return to home
            </Link>
          </motion.div>
        </div>
      </MotionConfig>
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
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <motion.header
          className="bar glass"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 32 }}
        >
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

          <div className="bar-actions">
            <RgbButton on={state.rgb.on} disabled={!canControl} onClick={() => void send({ type: "rgb", on: !state.rgb.on })} />
            <motion.button
              type="button"
              className="icon-btn round"
              onClick={() => setRgbOpen((o) => !o)}
              aria-label="RGB settings"
              aria-expanded={rgbOpen}
              title="RGB settings"
              whileTap={{ scale: 0.85 }}
            >
              <Icon name="sliders" size={19} />
            </motion.button>
            <ThemeToggle />
          </div>

          <div className="bar-meta">
            <button className="code" onClick={copyLink} title="Copy invite link">
              # {roomId} · {copied ? "link copied" : "copy link"}
            </button>
            <span className="muted small-text people-count">
              <Icon name="users" size={14} /> {people} {people === 1 ? "user" : "users"}
              {clockReady ? "" : " · syncing…"}
            </span>
          </div>
        </motion.header>

        <main className="grid">
          <motion.section
            className="stage surface"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 30, delay: 0.05 }}
          >
            <div className="video">
              {track?.source === "local" && (
                <LocalPlayer
                  track={track}
                  playback={state.playback}
                  serverNow={serverNow}
                  onEnded={onEnded}
                  volume={playerVolume}
                  nudgeMs={nudge}
                  onPlayingChange={setVideoPlaying}
                  onBlocked={setBlocked}
                />
              )}
              <Player
                track={track?.source === "local" ? null : track}
                playback={state.playback}
                serverNow={serverNow}
                onEnded={onEnded}
                onError={onPlayerError}
                volume={playerVolume}
                nudgeMs={nudge}
                onPlayingChange={setVideoPlaying}
                onBlocked={setBlocked}
              />
              {/* Our own cover hides YouTube's overlay (share, watch later, "Watch on YouTube") until the video really plays. */}
              <AnimatePresence>
                {track && track.source !== "local" && !videoPlaying && (
                  <motion.div
                    key={track.qid}
                    className="video-cover"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                  >
                    <img src={track.thumb || `https://i.ytimg.com/vi/${track.ytId}/hqdefault.jpg`} alt="" />
                    <div className="cover-shade" />
                    <div className="cover-center">
                      {blocked ? (
                        <motion.div className="tap-banner" initial={{ scale: 0.8 }} animate={{ scale: 1 }}>
                          Tap to start sound
                        </motion.div>
                      ) : state.playback.playing ? (
                        <span className="spin light big" />
                      ) : (
                        <Icon name="pause" size={34} />
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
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
          </motion.section>

          <motion.aside
            className="side surface"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 30, delay: 0.1 }}
          >
            <div className="only-desktop side-nav">
              <GlassNav items={mainItems} value={tab} onChange={setTab} label="Sections" />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab} className="tab-body" {...panelMotion}>
                {tab === "session" && (
                  <SessionPanel
                    state={state}
                    roomId={roomId}
                    clientId={clientId}
                    name={name}
                    onRename={onRename}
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
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div key={musicTab} className="tab-body" {...panelMotion}>
                        {musicTab === "search" ? (
                          <SearchPanel send={send} />
                        ) : (
                          <QueuePanel state={state} send={send} canControl={canControl} />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </>
                )}

                {tab === "fun" && (
                  <>
                    <div className="sub-nav">
                      <GlassNav variant="seg" items={funItems} value={funTab} onChange={setFunTab} label="Fun" />
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div key={funTab} className="tab-body" {...panelMotion}>
                        {funTab === "chat" ? (
                          <ChatPanel state={state} send={send} clientId={clientId} />
                        ) : (
                          <SpatialPanel state={state} clientId={clientId} serverNow={serverNow} send={send} canControl={canControl} />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.aside>
        </main>

        {/* Phones: the same navigation floats at the bottom, like a system tab bar. */}
        <div className="only-mobile float-nav">
          <GlassNav items={mainItems} value={tab} onChange={setTab} label="Sections" />
        </div>

        <AnimatePresence>
          {state.rgb.on && rgbHere && <RgbEdge key="rgb" rgb={state.rgb} serverNow={serverNow} />}
        </AnimatePresence>

        <AnimatePresence>
          {rgbOpen && (
            <RgbPanel
              rgb={state.rgb}
              send={send}
              canControl={canControl}
              showHere={rgbHere}
              setShowHere={changeRgbHere}
              onClose={() => setRgbOpen(false)}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
