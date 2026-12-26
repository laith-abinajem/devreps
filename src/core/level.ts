import { HistoryEntry, Intensity } from "./types";

const STREAK = 3;

/** The next intensity cap. Pass only entries since the last change, so one streak moves it one step. */
export function nextIntensity(current: Intensity, sinceChange: readonly HistoryEntry[]): Intensity {
  const answers = sinceChange
    .filter((entry) => entry.outcome === "easy" || entry.outcome === "done" || entry.outcome === "hard")
    .sort((a, b) => a.at - b.at)
    .slice(-STREAK);
  if (answers.length < STREAK) return current;
  if (answers.every((entry) => entry.outcome === "easy")) return Math.min(current + 1, 3) as Intensity;
  if (answers.every((entry) => entry.outcome === "hard")) return Math.max(current - 1, 1) as Intensity;
  return current;
}
