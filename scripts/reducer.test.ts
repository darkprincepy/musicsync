import assert from "node:assert/strict";
import { applyAction, LEAD_MS, MEMBER_TTL_MS, newRoom, positionAt } from "../src/lib/reducer.ts";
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

// join + first add auto-starts, scheduled in the future
let s = newRoom("123456", T0);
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
r = run(r, "alice", { type: "ended", qid: "t3" }, tPause + 10_000);
assert.equal(r.playback.playing, false);
assert.equal(r.playback.positionMs, 0);
// removing everything resets the room
r = run(r, "alice", { type: "remove", qid: "t3" }, tPause + 11_000);
assert.equal(r.index, -1);
assert.equal(r.queue.length, 0);

// presence: a stale member is pruned by someone else's action; a ping alone does not bump v
let p = newRoom("654321", T0);
p = run(p, "alice", { type: "join" }, T0);
p = run(p, "bob", { type: "join" }, T0);
const vBefore = p.v;
p = run(p, "alice", { type: "ping" }, T0 + 5000);
assert.equal(p.v, vBefore, "heartbeat must not bump the version");
p = run(p, "alice", { type: "ping" }, T0 + MEMBER_TTL_MS + 6000);
assert.deepEqual(Object.keys(p.members), ["alice"]);
assert.ok(p.v > vBefore, "pruning a member is a visible change");

// chat is capped and trimmed
let c = run(newRoom("111111", T0), "alice", { type: "join" }, T0);
for (let i = 0; i < 60; i++) c = run(c, "alice", { type: "chat", text: ` m${i} ` }, T0 + i);
assert.equal(c.chat.length, 50);
assert.equal(c.chat[0].text, "m10");
c = run(c, "alice", { type: "chat", text: "   " }, T0 + 100);
assert.equal(c.chat.length, 50, "blank messages are ignored");

console.log("reducer tests passed");
