import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Activity, Coach, CoachSettings } from "../src/coach";
import { AREAS, Move, parseMoves, parsePoses } from "../src/core";
import { State, Store } from "../src/store";

const load = (name: string): unknown => JSON.parse(readFileSync(join(process.cwd(), "moves", name), "utf8"));
const moves = parseMoves(load("moves.json"), parsePoses(load("poses.json")));
const START = new Date(2026, 0, 15, 10, 0).getTime();

function setup(state: Partial<State> = { place: "home" }, settings: Partial<CoachSettings> = {}) {
  let now = START;
  let timers: { at: number; run: () => void }[] = [];
  const store = new Store(join(mkdtempSync(join(tmpdir(), "devreps-")), "store.json"), assert.fail);
  store.update(() => state, now);
  const offers: { move: Move; reason: string; answer: (choice: "start" | "skip") => void }[] = [];
  const desktop: string[] = [];
  const welcomes: (() => void)[] = [];
  const coach = new Coach(
    moves,
    store,
    () => ({ dailyLimit: 10, minGapMinutes: 20, quietHours: [], desktopNotifications: true, celebrate: true, remindEveryMinutes: 20, ...settings }),
    {
      offer: (move, reason, answer) => offers.push({ move, reason, answer }),
      desktop: (title) => desktop.push(title),
      welcomeBack: (moved) => welcomes.push(moved),
      changed: () => undefined,
    },
    {
      now: () => now,
      after: (ms, run) => {
        const timer = { at: now + ms, run };
        timers.push(timer);
        return () => {
          timers = timers.filter((t) => t !== timer);
        };
      },
    },
  );
  const advance = (seconds: number) => {
    const end = now + seconds * 1000;
    for (;;) {
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (next === undefined) break;
      timers = timers.filter((t) => t !== next);
      now = next.at;
      next.run();
    }
    now = end;
  };
  const outcomes = () => store.read().history.map((entry) => entry.outcome);
  return { coach, store, offers, desktop, welcomes, advance, outcomes };
}
const build: Activity = { id: "1", key: "build", kind: "build" };

test("offers a move once an unknown build proves slow", () => {
  const { coach, offers, advance, outcomes } = setup();
  coach.started(build);
  advance(14);
  assert.equal(offers.length, 0);
  advance(1);
  assert.equal(offers[0]?.reason, "Build running");
  assert.ok(offers[0].move.seconds <= 45);
  offers[0].answer("start");
  assert.equal(coach.current?.phase, "active");
  coach.ended("1", true);
  assert.equal(coach.current?.finished, "Build finished");
  coach.answer("easy");
  assert.deepEqual(outcomes(), ["easy"]);
  assert.equal(coach.current, undefined);
});

test("stays silent for builds it knows are quick, and is early for slow ones", () => {
  const quick = setup({ place: "home", durations: { build: [8, 9, 10] } });
  quick.coach.started(build);
  quick.advance(100);
  assert.equal(quick.offers.length, 0);
  const slow = setup({ place: "home", durations: { build: [120] } });
  slow.coach.started(build);
  slow.advance(3);
  assert.equal(slow.offers.length, 1);
});

test("learns from finished runs, not failed ones", () => {
  const { coach, store, advance } = setup();
  coach.started(build);
  advance(5);
  coach.ended("1", false);
  assert.deepEqual(store.read().durations, {});
  coach.started(build);
  advance(8);
  coach.ended("1", true);
  assert.deepEqual(store.read().durations, { build: [8] });
});

test("closes the offer when the work ends, and counts only noticed ones as ignored", () => {
  const { coach, offers, advance, outcomes } = setup();
  coach.started(build);
  advance(20);
  coach.ended("1", true);
  assert.equal(coach.current, undefined);
  assert.deepEqual(outcomes(), []);
  offers[0]?.answer("start");
  assert.equal(coach.current, undefined, "a late answer changes nothing");

  advance(21 * 60);
  coach.presence(true, true);
  coach.started({ ...build, id: "2", key: "other" });
  advance(15 + 60);
  assert.deepEqual(outcomes(), ["ignored"]);
});

test("uses the desktop only when the user is in another app", () => {
  const { coach, desktop, advance } = setup();
  coach.started(build);
  advance(15);
  assert.deepEqual(desktop, []);
  coach.presence(false, false);
  advance(30);
  coach.ended("1", true);
  assert.deepEqual(desktop, ["Build finished"]);
  const off = setup({ place: "home" }, { desktopNotifications: false });
  off.coach.presence(false, false);
  off.coach.started(build);
  off.advance(60);
  off.coach.ended("1", true);
  assert.deepEqual(off.desktop, []);
});

test("stays quiet before setup, while paused and when the user is away", () => {
  for (const state of [{}, { place: "home" as const, pausedUntil: START + 3_600_000 }]) {
    const { coach, offers, advance } = setup(state);
    coach.started(build);
    advance(30);
    assert.equal(offers.length, 0);
  }
  const away = setup();
  away.advance(6 * 60);
  away.coach.started(build);
  away.advance(30);
  assert.equal(away.offers.length, 0);
});

test("asks after a long break and logs it", () => {
  const { coach, welcomes, advance, outcomes } = setup();
  advance(45 * 60);
  coach.presence(true, true);
  assert.equal(welcomes.length, 1);
  welcomes[0]?.();
  assert.deepEqual(outcomes(), ["done"]);
  advance(10 * 3600);
  coach.presence(true, true);
  assert.equal(welcomes.length, 1, "a night away is not a break");
});

test("respects sore areas, tired days and the level", () => {
  const sore = setup({ place: "home", maxIntensity: 3, sore: { legs: START + 1000, neck: START - 1000 } });
  const tired = setup({ place: "home", maxIntensity: 3, energy: { day: "2026-01-15", value: "tired" } });
  const seen = new Set<string>();
  for (let i = 0; i < 300; i++) {
    sore.coach.moveNow();
    const move = sore.coach.current?.move;
    assert.ok(move && !move.areas.includes("legs"));
    seen.add(move.id);
    tired.coach.moveNow();
    assert.equal(tired.coach.current?.move.intensity, 1);
  }
  assert.ok(seen.has("neck-tilt"), "an expired sore area is allowed again");
});

test("knows when injuries and sore areas leave no moves", () => {
  assert.equal(setup().coach.hasMoves(), true);
  assert.equal(setup({ place: "office", injuries: [...AREAS] }).coach.hasMoves(), false);
  const sore = Object.fromEntries(AREAS.map((area) => [area, START + 1000]));
  const { coach, advance } = setup({ place: "office", sore });
  assert.equal(coach.hasMoves(), false);
  advance(2);
  assert.equal(coach.hasMoves(), true, "sore areas expire");
});

test("brings a postponed move back after ten minutes, unless the user moved", () => {
  const { coach, offers, advance, outcomes } = setup();
  const tickFor = (minutes: number) => {
    for (let i = 0; i < minutes; i++) {
      advance(60);
      coach.presence(true, true);
      coach.tick();
    }
  };
  coach.celebrate("Tests passed");
  coach.later();
  assert.equal(coach.current, undefined);
  assert.deepEqual(outcomes(), []);
  tickFor(9);
  coach.celebrate("Tests passed");
  assert.equal(offers.length, 1, "nothing else shows while a reminder waits");
  tickFor(1);
  assert.equal(offers[1]?.reason, "Your reminder");
  assert.equal(offers[1].move, offers[0]?.move);

  coach.later();
  coach.moveNow();
  coach.answer("done");
  tickFor(15);
  assert.equal(offers.length, 2, "a finished move cancels the reminder");
});

test("a reminder waits for a pause to end", () => {
  const { coach, store, offers, advance } = setup();
  coach.celebrate("Tests passed");
  coach.later();
  store.update(() => ({ pausedUntil: START + 20 * 60_000 }), START);
  for (let i = 0; i < 19; i++) {
    advance(60);
    coach.presence(true, true);
    coach.tick();
  }
  assert.equal(offers.length, 1);
  advance(120);
  coach.tick();
  assert.equal(offers.length, 2);
});

test("raises the level once per streak", () => {
  const { coach, store, advance } = setup();
  for (let i = 0; i < 4; i++) {
    coach.moveNow();
    coach.answer("easy");
    advance(60);
  }
  assert.equal(store.read().maxIntensity, 2);
});

test("celebrates passing tests, and reminds by itself after 20 minutes", () => {
  const { coach, offers, advance } = setup();
  coach.started({ id: "t", key: "t", kind: "test" });
  advance(5);
  coach.ended("t", true);
  assert.equal(offers[0]?.reason, "Tests passed");
  offers[0].answer("skip");
  for (let i = 0; i < 21; i++) {
    advance(60);
    coach.presence(true, true);
    coach.tick();
  }
  assert.equal(offers[1]?.reason, "Time for a break");
});

test("keeps a damaged data file and starts fresh", () => {
  const folder = mkdtempSync(join(tmpdir(), "devreps-"));
  const file = join(folder, "store.json");
  writeFileSync(file, "{broken");
  const damaged: string[] = [];
  const store = new Store(file, (backup) => damaged.push(backup));
  assert.deepEqual(store.read().history, []);
  assert.equal(damaged.length, 1);
  assert.equal(readdirSync(folder).length, 1);
});
