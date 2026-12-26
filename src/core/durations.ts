const KEEP = 7;

/** Recent run times in seconds, by activity key. */
export type Durations = Record<string, number[]>;

export function recordDuration(durations: Durations, key: string, seconds: number): Durations {
  return { ...durations, [key]: [...(durations[key] ?? []), Math.round(seconds)].slice(-KEEP) };
}

/** The median of recent runs, or undefined for an activity not seen before. */
export function estimateSeconds(durations: Durations, key: string): number | undefined {
  const sorted = [...(durations[key] ?? [])].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}
