import assert from "node:assert/strict";
import { applyAction, isAdminOf, LEAD_MS, MEMBER_TTL_MS, newRoom, positionAt } from "../src/lib/reducer.ts";
import type { Action, RoomState, Track } from "../src/lib/types.ts";

let n = 0;
const id = () => `id${++n}`;
const T0 = 1_000_000;

const track = (qid: string, durationMs = 200_000): Track => ({
  qid,
  ytId: "dQw4w9WgXcQ",
  title: qid,
  artist: "a",
  durationMs,
  thumb: "",
  source: "youtube",
  addedBy: "x",
});

function run(s: RoomState, who: string, a: Action, now: number) {
  return applyAction(s, who, who, a, now, id).state;
}
const openRoom = (id: string, now: number): RoomState => ({ ...newRoom(id, now), perm: "everyone" });
const LATE = 400_000; // well past any track's end

// join + first add auto-starts, scheduled in the future
let s = openRoom("123456", T0);
s = run(s, "alice", { type: "join" }, T0);
s = run(s, "bob", { type: "join" }, T0);
assert.equal(Object.keys(s.members).length, 2);
s = run(s, "alice", { type: "add", track: track("t1") }, T0 + 1000);
assert.equal(s.index, 0);
assert.equal(s.playback.playing, true);
assert.equal(s.playback.anchorMs, T0 + 1000 + LEAD_MS);
assert.equal(positionAt(s.playback, T0 + 1000), 0, "position holds at 0 until the anchor");
assert.equal(positionAt(s.playback, T0 + 1000 + LEAD_MS + 5000), 5000);

// pause captures the position, play re-anchors ahead of now
const tPause = T0 + 1000 + LEAD_MS + 10_000;
s = run(s, "bob", { type: "pause" }, tPause);
assert.equal(s.playback.playing, false);
assert.equal(s.playback.positionMs, 10_000);
s = run(s, "bob", { type: "play" }, tPause + 4000);
assert.equal(s.playback.positionMs, 10_000);
assert.equal(s.playback.anchorMs, tPause + 4000 + LEAD_MS);

// seek is clamped to the track length
s = run(s, "alice", { type: "seek", positionMs: 9_999_999 }, tPause + 5000);
assert.equal(s.playback.positionMs, 200_000);

// two devices both report "ended": the queue advances exactly once
s = run(s, "alice", { type: "add", track: track("t2") }, tPause + 6000);
s = run(s, "alice", { type: "add", track: track("t3") }, tPause + 6000);
const afterFirst = run(s, "alice", { type: "ended", qid: "t1" }, tPause + 7000);
assert.equal(afterFirst.index, 1);
const afterSecond = run(afterFirst, "bob", { type: "ended", qid: "t1" }, tPause + 7050);
assert.equal(afterSecond.index, 1, "duplicate ended report must not skip a track");
assert.equal(afterSecond.v, afterFirst.v, "no-op must not bump the version");

// removing a track before the current one keeps the same track current
let r = run(afterSecond, "alice", { type: "remove", qid: "t1" }, tPause + 8000);
assert.equal(r.queue[r.index].qid, "t2");
// removing the current track plays the next one
r = run(r, "alice", { type: "remove", qid: "t2" }, tPause + 9000);
assert.equal(r.queue[r.index].qid, "t3");
// last track ending stops playback instead of looping
r = run(r, "alice", { type: "ended", qid: "t3" }, tPause + 9000 + LEAD_MS + 200_000);
assert.equal(r.playback.playing, false);
assert.equal(r.playback.positionMs, 0);
// removing everything resets the room
r = run(r, "alice", { type: "remove", qid: "t3" }, tPause + 11_000);
assert.equal(r.index, -1);
assert.equal(r.queue.length, 0);

// presence: a stale member is pruned by someone else's action; a ping alone does not bump v
let p = openRoom("654321", T0);
p = run(p, "alice", { type: "join" }, T0);
p = run(p, "bob", { type: "join" }, T0);
const vBefore = p.v;
p = run(p, "alice", { type: "ping" }, T0 + 5000);
assert.equal(p.v, vBefore, "heartbeat must not bump the version");
p = run(p, "alice", { type: "ping" }, T0 + MEMBER_TTL_MS + 6000);
assert.deepEqual(Object.keys(p.members), ["alice"]);
assert.ok(p.v > vBefore, "pruning a member is a visible change");

// chat is capped and trimmed
let c = run(openRoom("111111", T0), "alice", { type: "join" }, T0);
for (let i = 0; i < 60; i++) c = run(c, "alice", { type: "chat", text: ` m${i} ` }, T0 + i);
assert.equal(c.chat.length, 50);
assert.equal(c.chat[0].text, "m10");
c = run(c, "alice", { type: "chat", text: "   " }, T0 + 100);
assert.equal(c.chat.length, 50, "blank messages are ignored");

// first listener owns the room; new rooms only let admins control playback; everyone can queue
let a = newRoom("222222", T0);
a = run(a, "alice", { type: "join" }, T0);
a = run(a, "bob", { type: "join" }, T0);
assert.equal(a.owner, "alice");
assert.equal(a.perm, "admins");
assert.equal(isAdminOf(a, "alice"), true);
assert.equal(isAdminOf(a, "bob"), false);
a = run(a, "bob", { type: "add", track: track("b1") }, T0 + 5);
assert.equal(a.queue.length, 1, "anyone can add to the queue");
a = run(a, "alice", { type: "add", track: track("a1") }, T0 + 10);
a = run(a, "alice", { type: "play" }, T0 + 12);
const blocked = run(a, "bob", { type: "pause" }, T0 + 30 + LEAD_MS);
assert.equal(blocked.playback.playing, true, "non-admin cannot pause");
assert.equal(run(a, "bob", { type: "next" }, T0 + 30).index, a.index, "non-admin cannot skip");
assert.equal(run(a, "bob", { type: "perm", value: "everyone" }, T0 + 30).perm, "admins", "non-admin cannot change perm");
assert.equal(run(a, "bob", { type: "chat", text: "hi" }, T0 + 30).chat.length, 1, "chat is always allowed");
assert.deepEqual(run(a, "bob", { type: "admin", target: "bob", on: true }, T0 + 35).admins, [], "only the owner can grant admin");
a = run(a, "alice", { type: "admin", target: "bob", on: true }, T0 + 40);
assert.deepEqual(a.admins, ["bob"]);
assert.equal(run(a, "bob", { type: "pause" }, T0 + 50 + LEAD_MS).playback.playing, false, "promoted admin can pause");
assert.deepEqual(run(a, "bob", { type: "admin", target: "carol", on: true }, T0 + 60).admins, ["bob"], "admins cannot promote others");
// owner leaves: nobody inherits ownership; owner returning gets it back
a = run(a, "carol", { type: "join" }, T0 + 2 * 60_000);
assert.equal(a.owner, "alice");
assert.equal(isAdminOf(a, "carol"), false);
a = run(a, "alice", { type: "join" }, T0 + 3 * 60_000);
assert.equal(isAdminOf(a, "alice"), true);
assert.equal(run(a, "alice", { type: "admin", target: "alice", on: false }, T0 + 1).admins.includes("alice"), false);

// repeat one restarts the same track once, even when several devices report the end
let rep = openRoom("444444", T0);
rep = run(rep, "alice", { type: "join" }, T0);
rep = run(rep, "alice", { type: "add", track: track("r1") }, T0);
rep = run(rep, "alice", { type: "repeat", mode: "one" }, T0 + 1);
const endT = T0 + LEAD_MS + 200_000;
const restarted = run(rep, "alice", { type: "ended", qid: "r1" }, endT);
assert.equal(restarted.index, 0);
assert.equal(restarted.playback.positionMs, 0);
assert.equal(restarted.playback.anchorMs, endT + LEAD_MS);
const dup = run(restarted, "alice", { type: "ended", qid: "r1" }, endT + 900);
assert.equal(dup.v, restarted.v, "late duplicate end report must not restart again");
// repeat all wraps around, off stops
rep = run(rep, "alice", { type: "add", track: track("r2") }, T0 + 2);
rep = run(rep, "alice", { type: "repeat", mode: "all" }, T0 + 3);
rep = run(rep, "alice", { type: "select", index: 1 }, T0 + 4);
const wrapped = run(rep, "alice", { type: "ended", qid: "r2" }, T0 + 4 + LEAD_MS + 200_000);
assert.equal(wrapped.index, 0, "repeat all wraps to the first track");
// a track that cannot play is skipped immediately with force, and never loops on repeat one
let bad = run(openRoom("555555", T0), "alice", { type: "join" }, T0);
bad = run(bad, "alice", { type: "add", track: track("b1") }, T0);
bad = run(bad, "alice", { type: "repeat", mode: "one" }, T0 + 1);
bad = run(bad, "alice", { type: "ended", qid: "b1", force: true }, T0 + 2);
assert.equal(bad.playback.playing, false, "single unplayable track stops instead of looping");
// a track left "playing" for hours is finished by the first late report
let stale = run(openRoom("666666", T0), "alice", { type: "join" }, T0);
stale = run(stale, "alice", { type: "add", track: track("s1") }, T0);
stale = run(stale, "alice", { type: "add", track: track("s2") }, T0);
stale = run(stale, "alice", { type: "ended", qid: "s1" }, T0 + LATE * 100);
assert.equal(stale.index, 1);
// shuffle never repeats the current track back to back
let sh = run(openRoom("777777", T0), "alice", { type: "join" }, T0);
for (const q of ["x1", "x2", "x3", "x4"]) sh = run(sh, "alice", { type: "add", track: track(q) }, T0);
sh = run(sh, "alice", { type: "shuffle", on: true }, T0 + 1);
for (let i = 0; i < 30; i++) {
  const before = sh.index;
  sh = run(sh, "alice", { type: "next" }, T0 + 1000 + i * 7919);
  assert.notEqual(sh.index, before);
}
// spatial + position are clamped
let sp = run(openRoom("888888", T0), "alice", { type: "join" }, T0);
sp = run(sp, "alice", { type: "spatial", on: true, periodMs: 1, sx: 9 }, T0 + 5);
assert.equal(sp.spatial.on, true);
assert.equal(sp.spatial.periodMs, 3000);
assert.equal(sp.spatial.sx, 1);
sp = run(sp, "alice", { type: "pos", x: -4, y: 0.25 }, T0 + 6);
assert.equal(sp.members.alice.x, 0);
assert.equal(sp.members.alice.y, 0.25);

// rgb lighting: clamped, permission-gated, shared by the room
let rg = run(openRoom("999999", T0), "alice", { type: "join" }, T0);
rg = run(rg, "bob", { type: "join" }, T0);
rg = run(rg, "alice", { type: "rgb", on: true, mode: "chase", speed: 99, width: 1, hue: 400, bpm: 5 }, T0 + 10);
assert.equal(rg.rgb.on, true);
assert.equal(rg.rgb.mode, "chase");
assert.equal(rg.rgb.speed, 10);
assert.equal(rg.rgb.width, 2);
assert.equal(rg.rgb.hue, 360);
assert.equal(rg.rgb.bpm, 40);
rg = run(rg, "alice", { type: "perm", value: "admins" }, T0 + 20);
assert.equal(run(rg, "bob", { type: "rgb", on: false }, T0 + 30).rgb.on, true, "non-admin cannot toggle rgb when perm=admins");

// beat options clamp, align keeps mode, reset restores defaults but keeps on
let rb = run(openRoom("888888", T0), "alice", { type: "join" }, T0);
rb = run(rb, "alice", { type: "rgb", on: true, mode: "solid", beat: true, beatDepth: 500, beatDecay: 0, sat: -5, reverse: true, beatMetro: false }, T0 + 5);
assert.equal(rb.rgb.beat, true);
assert.equal(rb.rgb.beatDepth, 100);
assert.equal(rb.rgb.beatDecay, 1);
assert.equal(rb.rgb.sat, 0);
assert.equal(rb.rgb.reverse, true);
assert.equal(rb.rgb.beatMetro, false);
rb = run(rb, "alice", { type: "rgb", sidesOnly: true, colors: ["#FF0000", "bad", "#00ff00"] }, T0 + 6);
assert.equal(rb.rgb.sidesOnly, true);
assert.deepEqual(rb.rgb.colors, ["#ff0000", "#00ff00"]);
rb = run(rb, "alice", { type: "rgb", align: true }, T0 + 99);
assert.equal(rb.rgb.mode, "solid");
assert.equal(rb.rgb.anchorMs, T0 + 99);
rb = run(rb, "alice", { type: "rgb", reset: true }, T0 + 120);
assert.equal(rb.rgb.on, true, "reset keeps lights on");
assert.equal(rb.rgb.mode, "rainbow");
assert.equal(rb.rgb.beat, false);
assert.equal(rb.rgb.sat, 100);
assert.equal(rb.rgb.beatMetro, true);

console.log("reducer tests passed");
