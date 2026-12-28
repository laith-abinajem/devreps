import {
  ActivityKind, Area, AWAY_BREAK, canPrompt, dayKey, estimateSeconds, HistoryEntry, isAllowed, KIND_LABELS, Limits, Move,
  nextIntensity, Nudge, Outcome, pickMove, Profile, recordDuration, SessionTracker,
} from "./core";
import { energyToday, soreAreas, State, Store } from "./store";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const SHORTEST_WAIT = 20;
const LONGEST_MOVE_WINDOW = 180;
/** A known activity gets a prompt soon; an unknown one must first prove it is slow. */
const KNOWN_DELAY = 3;
const UNKNOWN_DELAY = 15;
const UNKNOWN_WAIT = 45;
const OFFER_LIFETIME = 60 * SECOND;
const SNOOZE = 10 * MINUTE;
const NOTICED_AFTER = 20 * SECOND;
const NOTABLE_RUN = 30;
const IDLE_IN_WINDOW = 5 * MINUTE;
const IDLE_ELSEWHERE = 30 * MINUTE;
const LONG_AWAY = 30 * MINUTE;
const LONGEST_AWAY = 4 * 60 * MINUTE;
const CELEBRATION_SECONDS = 30;

export interface Activity {
  id: string;
  /** Identifies the same work across runs, for learning how long it takes. */
  key: string;
  kind: ActivityKind;
}

export interface CoachSettings extends Limits {
  desktopNotifications: boolean;
  celebrate: boolean;
  remindEveryMinutes: number;
}

export interface Current {
  move: Move;
  reason: string;
  phase: "offered" | "active";
  /** Set when the work that caused the move has ended. */
  finished?: string;
}

export interface CoachUi {
  /** Shows the offer inside VS Code and calls back if the user answers there. */
  offer(move: Move, reason: string, answer: (choice: "start" | "skip") => void): void;
  desktop(title: string, body: string): void;
  /** Asks a returning user whether they moved. */
  welcomeBack(moved: () => void): void;
  /** The current move or the stored data changed. */
  changed(): void;
}

export interface Clock {
  now(): number;
  after(ms: number, run: () => void): () => void;
}

interface Running {
  activity: Activity;
  startedAt: number;
  cancelTimer: () => void;
}

export class Coach {
  current: Current | undefined;
  readonly session: SessionTracker;
  private readonly running = new Map<string, Running>();
  private offeredAt = 0;
  private offerActivity: string | undefined;
  private cancelExpiry: () => void = () => undefined;
  private lastPromptAt = -Infinity;
  private snoozed: { move: Move; until: number } | undefined;
  private focused = true;
  private lastActive: number;

  constructor(
    private readonly moves: readonly Move[],
    private readonly store: Store,
    private readonly settings: () => CoachSettings,
    private readonly ui: CoachUi,
    private readonly clock: Clock,
  ) {
    this.lastActive = clock.now();
    this.session = new SessionTracker(this.lastActive);
  }

  presence(focused: boolean, active: boolean): void {
    const now = this.clock.now();
    this.focused = focused;
    if (!focused || !active) return;
    const away = now - this.lastActive;
    this.lastActive = now;
    if (away < LONG_AWAY) return;
    this.snoozed = undefined;
    this.session.rested(now);
    if (away <= LONGEST_AWAY && this.quietReason() === undefined) {
      this.ui.welcomeBack(() => this.record(AWAY_BREAK, "done"));
    }
  }

  started(activity: Activity): void {
    this.running.get(activity.id)?.cancelTimer();
    const estimate = estimateSeconds(this.store.read().durations, activity.key);
    const delay = estimate === undefined ? UNKNOWN_DELAY : KNOWN_DELAY;
    const wait = estimate === undefined ? UNKNOWN_WAIT : Math.min(estimate - KNOWN_DELAY, LONGEST_MOVE_WINDOW);
    const cancelTimer =
      wait < SHORTEST_WAIT
        ? () => undefined
        : this.clock.after(delay * SECOND, () => {
            this.offer(`${KIND_LABELS[activity.kind]} running`, wait, this.typingAreas(), activity.id);
          });
    this.running.set(activity.id, { activity, startedAt: this.clock.now(), cancelTimer });
  }

  ended(id: string, success: boolean | undefined): void {
    const run = this.running.get(id);
    if (run === undefined) return;
    this.running.delete(id);
    run.cancelTimer();

    const seconds = (this.clock.now() - run.startedAt) / SECOND;
    // A failed run stops early, so it says nothing about how long a full run takes.
    if (success !== false) {
      this.store.update(
        (state) => ({ durations: recordDuration(state.durations, run.activity.key, seconds) }),
        this.clock.now(),
      );
    }

    const label = KIND_LABELS[run.activity.kind];
    const result = success === false ? `${label} failed` : `${label} finished`;
    const causedCurrent = this.current !== undefined && this.offerActivity === id;
    if (causedCurrent && this.current?.phase === "offered") this.withdraw();
    else if (causedCurrent && this.current !== undefined) {
      this.current = { ...this.current, finished: result };
      this.ui.changed();
    }

    if (seconds >= NOTABLE_RUN && !this.focused && this.settings().desktopNotifications && this.quietReason() !== "quiet-hours") {
      this.ui.desktop(result, "Your VS Code window is ready for you.");
    }
    if (!causedCurrent && this.focused && success === true && run.activity.kind === "test") this.celebrate("Tests passed");
  }

  /** Drops an activity whose end was never reported. */
  forget(id: string): void {
    this.running.get(id)?.cancelTimer();
    this.running.delete(id);
  }

  celebrate(reason: string): void {
    if (this.settings().celebrate) this.offer(reason, CELEBRATION_SECONDS, this.typingAreas());
  }

  /** Call regularly to catch long typing, long debugging and the regular reminder. */
  tick(): void {
    const now = this.clock.now();
    if (this.isAway(now)) return;
    if (this.snoozed !== undefined) return this.remind(this.snoozed, now);
    const nudge = this.session.due(now, this.settings().remindEveryMinutes);
    if (nudge !== undefined && this.offer(nudgeText(nudge), nudge.seconds, nudge.favor)) this.session.rested(now);
  }

  /** False when the injuries and sore areas rule out every move. */
  hasMoves(): boolean {
    return this.pick(LONGEST_MOVE_WINDOW, [], this.store.read(), this.clock.now()) !== undefined;
  }

  /** Starts a move on request, whatever the limits say. Returns false when none fits. */
  moveNow(): boolean {
    const now = this.clock.now();
    const move = this.pick(LONGEST_MOVE_WINDOW, this.typingAreas(), this.store.read(), now);
    if (move === undefined) return false;
    this.cancelExpiry();
    this.offerActivity = undefined;
    this.lastPromptAt = now;
    this.current = { move, reason: "Your pick", phase: "active" };
    this.ui.changed();
    return true;
  }

  start(): void {
    if (this.current?.phase !== "offered") return;
    this.cancelExpiry();
    this.current = { ...this.current, phase: "active" };
    this.ui.changed();
  }

  /** Puts the offer away and brings it back in ten minutes. */
  later(): void {
    if (this.current?.phase !== "offered") return;
    this.snoozed = { move: this.current.move, until: this.clock.now() + SNOOZE };
    this.clear();
    this.ui.changed();
  }

  answer(outcome: Exclude<Outcome, "ignored">): void {
    if (this.current === undefined) return;
    const { move } = this.current;
    this.clear();
    this.record(move.id, outcome);
  }

  /** Why no prompt may show now, or undefined when one may. */
  quietReason(): string | undefined {
    const now = this.clock.now();
    const state = this.store.read();
    if (state.place === undefined) return "not-set-up";
    if (state.pausedUntil > now) return "paused";
    const limits = this.settings();
    const decision = canPrompt(state.history, limits, new Date(now));
    if (!decision.allowed) return decision.reason;
    return now - this.lastPromptAt < limits.minGapMinutes * MINUTE ? "too-soon" : undefined;
  }

  private offer(reason: string, waitSeconds: number, favor: readonly Area[], activityId?: string): boolean {
    const now = this.clock.now();
    if (this.current !== undefined || this.snoozed !== undefined || this.isAway(now) || this.quietReason() !== undefined) return false;
    const move = this.pick(waitSeconds, favor, this.store.read(), now);
    if (move === undefined) return false;
    this.show(move, reason, activityId);
    return true;
  }

  /** The user asked for this one, so only a pause or quiet hours hold it back. */
  private remind({ move, until }: { move: Move; until: number }, now: number): void {
    const quiet = this.quietReason();
    if (now < until || this.current !== undefined || quiet === "paused" || quiet === "quiet-hours") return;
    this.snoozed = undefined;
    const state = this.store.read();
    const context = { profile: this.profile(state, now), waitSeconds: LONGEST_MOVE_WINDOW, favor: [], history: state.history, now };
    const next = isAllowed(move, context) ? move : pickMove(this.moves, context);
    if (next !== undefined) this.show(next, "Your reminder");
  }

  private show(move: Move, reason: string, activityId?: string): void {
    const now = this.clock.now();
    const offered: Current = { move, reason, phase: "offered" };
    this.current = offered;
    this.offerActivity = activityId;
    this.offeredAt = now;
    this.lastPromptAt = now;
    this.cancelExpiry = this.clock.after(OFFER_LIFETIME, () => this.withdraw());
    if (!this.focused && this.settings().desktopNotifications) {
      this.ui.desktop(`${reason}: time to move`, `${move.name}, ${move.seconds} seconds`);
    }
    this.ui.offer(move, reason, (choice) => {
      // The message can outlive its offer, so a late answer must not touch a newer one.
      if (this.current !== offered) return;
      if (choice === "start") this.start();
      else this.answer("skipped");
    });
    this.ui.changed();
  }

  private withdraw(): void {
    if (this.current?.phase !== "offered") return;
    const { move } = this.current;
    const noticed = this.clock.now() - this.offeredAt >= NOTICED_AFTER;
    this.clear();
    if (noticed) this.record(move.id, "ignored");
    else this.ui.changed();
  }

  private clear(): void {
    this.cancelExpiry();
    this.current = undefined;
    this.offerActivity = undefined;
  }

  private record(moveId: string, outcome: Outcome): void {
    const now = this.clock.now();
    const entry: HistoryEntry = { moveId, at: now, outcome };
    this.store.update((state) => {
      const history = [...state.history, entry];
      const known = history.filter((e) => e.at > state.levelChangedAt && e.moveId !== AWAY_BREAK);
      const maxIntensity = nextIntensity(state.maxIntensity, known);
      return maxIntensity === state.maxIntensity ? { history } : { history, maxIntensity, levelChangedAt: now };
    }, now);
    if (outcome !== "skipped" && outcome !== "ignored") {
      this.snoozed = undefined;
      this.session.rested(now);
    }
    this.ui.changed();
  }

  private pick(waitSeconds: number, favor: readonly Area[], state: State, now: number): Move | undefined {
    return pickMove(this.moves, { profile: this.profile(state, now), waitSeconds, favor, history: state.history, now });
  }

  private profile(state: State, now: number): Profile {
    return {
      place: state.place ?? "office",
      injuries: [...state.injuries, ...soreAreas(state, now)],
      maxIntensity: energyToday(state, now) === "tired" ? 1 : state.maxIntensity,
    };
  }

  private typingAreas(): readonly Area[] {
    return this.session.typedLong(this.clock.now()) ? ["wrists", "neck", "shoulders"] : [];
  }

  private isAway(now: number): boolean {
    return now - this.lastActive > (this.focused ? IDLE_IN_WINDOW : IDLE_ELSEWHERE);
  }
}

function nudgeText(nudge: Nudge): string {
  return { typing: "Long typing streak", debug: "Long debugging session", regular: "Time for a break" }[nudge.reason];
}

export const needsPlace = (state: State, now: number): boolean => state.placeDay !== dayKey(now);
