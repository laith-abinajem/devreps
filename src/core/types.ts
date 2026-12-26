export const PLACES = ["office", "home"] as const;
export type Place = (typeof PLACES)[number];

export const AREAS = ["eyes", "neck", "shoulders", "wrists", "back", "chest", "core", "legs", "calves"] as const;
export type Area = (typeof AREAS)[number];

export const INTENSITIES = [1, 2, 3] as const;
export type Intensity = (typeof INTENSITIES)[number];

export interface Move {
  id: string;
  name: string;
  places: Place[];
  /** Body areas the move works. An injury in any of them rules the move out. */
  areas: Area[];
  seconds: number;
  intensity: Intensity;
  steps: string[];
}

export type Outcome = "done" | "easy" | "hard" | "skipped" | "ignored";

export interface HistoryEntry {
  moveId: string;
  /** Epoch milliseconds. */
  at: number;
  outcome: Outcome;
}

export interface Profile {
  place: Place;
  injuries: Area[];
  maxIntensity: Intensity;
}
