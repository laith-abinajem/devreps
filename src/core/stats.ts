import { AREAS, Area, HistoryEntry, Move } from "./types";
import { wasPerformed } from "./picker";

/** A break the user took away from the desk and logged with one tap. */
export const AWAY_BREAK = "away-break";

export interface Stats {
  /** Moves per day, oldest first, ending today. */
  days: { day: string; count: number }[];
  streak: number;
  todayAreas: Area[];
  week: { moves: number; minutes: number; favorite: string | undefined };
}

export function dayKey(time: number): string {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Days are stepped by calendar date, since a clock change makes some days 23 or 25 hours long. */
function daysBack(now: number, back: number): string {
  const date = new Date(now);
  return dayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - back, 12).getTime());
}

export function computeStats(history: readonly HistoryEntry[], moves: readonly Move[], now: number, length: number): Stats {
  const performed = history.filter(wasPerformed);
  const counts = new Map<string, number>();
  for (const entry of performed) counts.set(dayKey(entry.at), (counts.get(dayKey(entry.at)) ?? 0) + 1);

  const days = Array.from({ length }, (_, i) => {
    const day = daysBack(now, length - 1 - i);
    return { day, count: counts.get(day) ?? 0 };
  });

  // Today does not break a streak while it is still empty.
  let streak = counts.has(daysBack(now, 0)) ? 1 : 0;
  for (let back = 1; counts.has(daysBack(now, back)); back++) streak++;

  const byId = new Map(moves.map((move) => [move.id, move]));
  const today = new Set(
    performed.filter((entry) => dayKey(entry.at) === dayKey(now)).flatMap((entry) => byId.get(entry.moveId)?.areas ?? []),
  );

  const weekDays = new Set(Array.from({ length: 7 }, (_, back) => daysBack(now, back)));
  const week = performed.filter((entry) => weekDays.has(dayKey(entry.at)));
  const perMove = new Map<string, number>();
  let seconds = 0;
  for (const entry of week) {
    const move = byId.get(entry.moveId);
    if (move === undefined) continue;
    seconds += move.seconds;
    perMove.set(move.name, (perMove.get(move.name) ?? 0) + 1);
  }
  const favorite = [...perMove].sort((a, b) => b[1] - a[1])[0]?.[0];

  return {
    days,
    streak,
    todayAreas: AREAS.filter((area) => today.has(area)),
    week: { moves: week.length, minutes: Math.round(seconds / 60), favorite },
  };
}
