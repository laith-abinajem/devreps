import { HistoryEntry } from "./types";

const MINUTE = 60 * 1000;
const IGNORES_BEFORE_PAUSE = 2;
const IGNORE_PAUSE = 60 * MINUTE;

export interface QuietHours {
  /** Minutes after local midnight. An end before the start runs past midnight. */
  start: number;
  end: number;
}

export interface Limits {
  dailyLimit: number;
  minGapMinutes: number;
  quietHours: readonly QuietHours[];
}

export type Decision = { allowed: true } | { allowed: false; reason: "quiet-hours" | "daily-limit" | "too-soon" | "ignored" };

function isQuiet({ start, end }: QuietHours, minute: number): boolean {
  return start <= end ? minute >= start && minute < end : minute >= start || minute < end;
}

/** Decides whether a prompt may be shown now. */
export function canPrompt(history: readonly HistoryEntry[], limits: Limits, now: Date): Decision {
  const minute = now.getHours() * 60 + now.getMinutes();
  if (limits.quietHours.some((hours) => isQuiet(hours, minute))) return { allowed: false, reason: "quiet-hours" };

  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const today = history.filter((entry) => entry.at >= midnight && entry.outcome !== "ignored");
  if (today.length >= limits.dailyLimit) return { allowed: false, reason: "daily-limit" };

  const recent = [...history].sort((a, b) => b.at - a.at);
  const last = recent[0];
  if (last === undefined) return { allowed: true };

  const sinceLast = now.getTime() - last.at;
  const lastFew = recent.slice(0, IGNORES_BEFORE_PAUSE);
  const allIgnored = lastFew.length === IGNORES_BEFORE_PAUSE && lastFew.every((entry) => entry.outcome === "ignored");
  if (allIgnored && sinceLast < IGNORE_PAUSE) return { allowed: false, reason: "ignored" };
  if (sinceLast < limits.minGapMinutes * MINUTE) return { allowed: false, reason: "too-soon" };
  return { allowed: true };
}

/** Reads "HH:MM-HH:MM", or returns undefined when the text is not a valid range. */
export function parseQuietHours(text: string): QuietHours | undefined {
  const match = /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*-\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(text);
  if (match === null) return undefined;
  const [startHour, startMinute, endHour, endMinute] = match.slice(1).map(Number) as [number, number, number, number];
  return { start: startHour * 60 + startMinute, end: endHour * 60 + endMinute };
}
