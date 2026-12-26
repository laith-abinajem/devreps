import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { canPrompt, HistoryEntry, Limits, Move, nextIntensity, Outcome, parseMoves, parsePoses, PickContext, pickMove, score } from "../src/core";

const load = (name: string): unknown => JSON.parse(readFileSync(join(process.cwd(), "moves", name), "utf8"));
const poses = parsePoses(load("poses.json"));
const moves = parseMoves(load("moves.json"), poses);
const now = new Date(2026, 0, 15, 12, 0);
const minutesAgo = (minutes: number) => now.getTime() - minutes * 60_000;
const entry = (moveId: string, minutes: number, outcome: Outcome = "done"): HistoryEntry => ({
  moveId,
  at: minutesAgo(minutes),
  outcome,
});
const find = (id: string): Move => {
  const move = moves.find((m) => m.id === id);
  assert.ok(move, `${id} exists`);
  return move;
};
const context = (changes: Partial<PickContext> = {}): PickContext => ({
  profile: { place: "home", injuries: [], maxIntensity: 3 },
  waitSeconds: 600,
  favor: [],
  history: [],
  now: now.getTime(),
  ...changes,
});
/** Every move the picker can return, found by sweeping the random value. */
const reachable = (ctx: PickContext): Move[] => {
  const found = new Set<Move>();
  for (let i = 0; i < 2000; i++) {
    const move = pickMove(moves, ctx, () => i / 2000);
    if (move) found.add(move);
  }
  return [...found];
};

test("ships 20 valid moves", () => assert.equal(moves.length, 20));

test("reports every problem in contributed moves", () => {
  const bad = [{ ...find("squats"), places: ["gym"], seconds: 0 }, find("plank"), find("plank")];
  assert.throws(() => parseMoves(bad, poses), /squats: places[\s\S]*squats: seconds[\s\S]*plank: id is used twice/);
  assert.throws(() => parseMoves({}, poses), /must be a list/);
  assert.throws(() => parseMoves([{ ...find("squats"), poses: ["stand", "fly"] }], poses), /squats: poses/);
  assert.throws(() => parsePoses({ a: { joints: {} } }), /a: head/);
});

test("never suggests home moves in the office", () => {
  const picks = reachable(context({ profile: { place: "office", injuries: [], maxIntensity: 3 } }));
  assert.ok(picks.length > 5);
  assert.ok(picks.every((move) => move.places.includes("office")));
  assert.ok(!picks.includes(find("squats")));
});

test("fits the wait", () => {
  const picks = reachable(context({ waitSeconds: 20 }));
  assert.ok(picks.length > 0);
  assert.ok(picks.every((move) => move.seconds <= 20));
  assert.equal(pickMove(moves, context({ waitSeconds: 5 })), undefined);
});

test("respects injuries and the intensity cap", () => {
  const picks = reachable(context({ profile: { place: "home", injuries: ["wrists"], maxIntensity: 2 } }));
  assert.ok(picks.length > 0);
  assert.ok(picks.every((move) => !move.areas.includes("wrists") && move.intensity <= 2));
});

test("does not repeat the last move", () => {
  assert.ok(!reachable(context({ history: [entry("squats", 30)] })).includes(find("squats")));
});

test("prefers rested areas, liked moves and favored areas", () => {
  const plain = context();
  const squats = find("squats");
  const wrists = find("wrist-circles");
  assert.ok(score(squats, context({ history: [entry("lunges", 30)] }), moves) < score(squats, plain, moves));
  const skipped = [1, 2, 3].map((n) => entry("squats", n * 60, "skipped"));
  assert.ok(score(squats, context({ history: skipped }), moves) < score(squats, plain, moves));
  assert.ok(score(wrists, context({ favor: ["wrists"] }), moves) > score(wrists, plain, moves));
});

const limits: Limits = { dailyLimit: 3, minGapMinutes: 20, quietHours: [] };
const reason = (history: HistoryEntry[], changes: Partial<Limits> = {}, at = now) => {
  const decision = canPrompt(history, { ...limits, ...changes }, at);
  return decision.allowed ? "allowed" : decision.reason;
};

test("limits prompts by gap and by day", () => {
  assert.equal(reason([]), "allowed");
  assert.equal(reason([entry("squats", 5)]), "too-soon");
  assert.equal(reason([entry("squats", 20)]), "allowed");
  assert.equal(reason([30, 60, 90].map((n) => entry("squats", n))), "daily-limit");
  assert.equal(reason([30, 60, 24 * 60].map((n) => entry("squats", n))), "allowed");
});

test("goes quiet for an hour after two ignored prompts", () => {
  assert.equal(reason([entry("squats", 30, "ignored"), entry("plank", 55, "ignored")]), "ignored");
  assert.equal(reason([entry("squats", 60, "ignored"), entry("plank", 90, "ignored")]), "allowed");
  assert.equal(reason([entry("squats", 30, "ignored"), entry("plank", 55)]), "allowed");
});

test("respects quiet hours, also past midnight", () => {
  assert.equal(reason([], { quietHours: [{ start: 11 * 60, end: 13 * 60 }] }), "quiet-hours");
  assert.equal(reason([], { quietHours: [{ start: 11 * 60, end: 12 * 60 }] }), "allowed");
  const night = { quietHours: [{ start: 22 * 60, end: 7 * 60 }] };
  assert.equal(reason([], night, new Date(2026, 0, 15, 23, 0)), "quiet-hours");
  assert.equal(reason([], night, new Date(2026, 0, 15, 6, 0)), "quiet-hours");
  assert.equal(reason([], night), "allowed");
});

test("changes the level only on a steady streak", () => {
  const run = (...outcomes: Outcome[]) => outcomes.map((outcome, i) => entry("squats", 100 - i, outcome));
  assert.equal(nextIntensity(1, run("easy", "easy", "easy")), 2);
  assert.equal(nextIntensity(3, run("easy", "easy", "easy")), 3);
  assert.equal(nextIntensity(2, run("hard", "hard", "hard")), 1);
  assert.equal(nextIntensity(2, run("easy", "done", "easy")), 2);
  assert.equal(nextIntensity(2, run("easy", "easy")), 2);
});
