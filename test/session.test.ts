import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyCommand, computeStats, dayKey, Durations, estimateSeconds, Move, parseQuietHours, recordDuration, SessionTracker,
} from "../src/core";

const MINUTE = 60_000;

test("learns how long an activity takes", () => {
  let durations: Durations = {};
  assert.equal(estimateSeconds(durations, "a"), undefined);
  for (const seconds of [10, 500, 30]) durations = recordDuration(durations, "a", seconds);
  assert.equal(estimateSeconds(durations, "a"), 30);
  for (let i = 0; i < 20; i++) durations = recordDuration(durations, "a", 60);
  assert.equal(durations.a?.length, 7);
  assert.equal(estimateSeconds(durations, "a"), 60);
});

test("knows which commands are a wait", () => {
  const cases: [string, string | undefined][] = [
    ["npm test", "test"], ["CI=1 npm run test:unit", "test"], ["go test ./...", "test"], ["npm ci", "install"],
    ["cargo build --release", "build"], ["time make", "build"], ["npm run lint", "check"],
    ["npm run dev", undefined], ["npm start", undefined], ["npm run test:watch", undefined], ["npx vitest --watch", undefined],
    ["vim test.ts", undefined], ["cat build.log", undefined], ["ls", undefined], ["", undefined],
  ];
  for (const [command, kind] of cases) assert.equal(classifyCommand(command), kind, command);
});

test("nudges after long typing, at a pause", () => {
  const session = new SessionTracker(0);
  let now = 0;
  for (; now <= 26 * MINUTE; now += 10_000) session.key(now);
  assert.equal(session.due(now, 0), undefined);
  assert.equal(session.due(now + 20_000, 0)?.reason, "typing");
  session.rested(now + 20_000);
  assert.equal(session.due(now + 40_000, 0), undefined);
});

test("a break in typing starts a new streak", () => {
  const session = new SessionTracker(0);
  for (let now = 0; now <= 20 * MINUTE; now += MINUTE) session.key(now);
  for (let now = 25 * MINUTE; now <= 40 * MINUTE; now += MINUTE) session.key(now);
  assert.equal(session.due(41 * MINUTE, 0), undefined);
});

test("nudges after long debugging, and regularly unless turned off", () => {
  const debug = new SessionTracker(0);
  debug.debugStarted(0);
  assert.equal(debug.due(19 * MINUTE, 20), undefined);
  assert.equal(debug.due(20 * MINUTE, 20)?.reason, "debug");
  debug.debugEnded();
  assert.equal(debug.due(19 * MINUTE, 20), undefined);
  assert.equal(debug.due(20 * MINUTE, 20)?.reason, "regular");
  assert.equal(debug.due(60 * MINUTE, 0), undefined);
  debug.rested(20 * MINUTE);
  assert.equal(debug.due(39 * MINUTE, 20), undefined);
  assert.equal(debug.due(40 * MINUTE, 20)?.reason, "regular");
});

test("reads quiet hours", () => {
  assert.deepEqual(parseQuietHours("9:00-10:30"), { start: 540, end: 630 });
  for (const bad of ["", "25:00-26:00", "9-10", "09:60-10:00"]) assert.equal(parseQuietHours(bad), undefined);
});

test("computes the graph, streak, areas and week", () => {
  const move: Move = { id: "a", name: "A", places: ["home"], areas: ["legs"], seconds: 60, intensity: 1, steps: ["x"], poses: ["a", "b"], tempo: 1 };
  const at = (back: number) => new Date(2026, 2, 31 - back, 9).getTime();
  const history = [0, 0, 1, 2, 4, 9].map((back) => ({ moveId: "a", at: at(back), outcome: "done" as const }));
  history.push({ moveId: "a", at: at(3), outcome: "skipped" as never });
  const stats = computeStats(history, [move], at(0), 14);
  assert.equal(stats.days.length, 14);
  assert.deepEqual(stats.days.at(-1), { day: dayKey(at(0)), count: 2 });
  assert.equal(new Set(stats.days.map((d) => d.day)).size, 14);
  assert.equal(stats.streak, 3);
  assert.deepEqual(stats.todayAreas, ["legs"]);
  assert.deepEqual(stats.week, { moves: 5, minutes: 5, favorite: "A" });
  assert.equal(computeStats(history.slice(2), [move], at(0), 14).streak, 2);
});
