import { Area } from "./types";

const MINUTE = 60 * 1000;
const STREAK_BREAK = 3 * MINUTE;
const LONG_TYPING = 25 * MINUTE;
const LONG_DEBUG = 20 * MINUTE;
const PAUSE = 20 * 1000;

export type NudgeReason = "typing" | "debug" | "regular";

export interface Nudge {
  reason: NudgeReason;
  favor: readonly Area[];
  seconds: number;
}

const NUDGES: Record<NudgeReason, Nudge> = {
  typing: { reason: "typing", favor: ["wrists", "neck", "shoulders"], seconds: 45 },
  debug: { reason: "debug", favor: ["eyes", "back", "legs"], seconds: 45 },
  regular: { reason: "regular", favor: ["eyes", "legs", "back"], seconds: 45 },
};

/** Follows a work session and finds the moments to suggest a move without a wait. */
export class SessionTracker {
  private typingSince: number | undefined;
  private lastKey = -Infinity;
  private debugSince: number | undefined;
  private restedAt: number;

  constructor(now: number) {
    this.restedAt = now;
  }

  key(now: number): void {
    if (this.typingSince === undefined || now - this.lastKey > STREAK_BREAK) this.typingSince = now;
    this.lastKey = now;
  }

  debugStarted(now: number): void {
    this.debugSince ??= now;
  }

  debugEnded(): void {
    this.debugSince = undefined;
  }

  /** Call after a move, a suggestion or a real break. */
  rested(now: number): void {
    this.typingSince = undefined;
    this.restedAt = now;
    if (this.debugSince !== undefined) this.debugSince = now;
  }

  typedLong(now: number): boolean {
    return (
      this.typingSince !== undefined &&
      now - this.lastKey <= STREAK_BREAK &&
      this.lastKey - this.typingSince >= LONG_TYPING
    );
  }

  /** A nudge that is due, held back until the typing pauses. Zero minutes turns the regular reminder off. */
  due(now: number, remindEveryMinutes: number): Nudge | undefined {
    if (now - this.lastKey < PAUSE) return undefined;
    if (this.typedLong(now)) return NUDGES.typing;
    if (this.debugSince !== undefined && now - this.debugSince >= LONG_DEBUG) return NUDGES.debug;
    if (remindEveryMinutes > 0 && now - this.restedAt >= remindEveryMinutes * MINUTE) return NUDGES.regular;
    return undefined;
  }
}
