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
  /** The two poses the character moves between. */
  poses: [string, string];
  /** Seconds from one pose to the other. */
  tempo: number;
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

export const JOINTS = [
  "head", "neck", "hip", "elbowL", "handL", "elbowR", "handR", "kneeL", "footL", "kneeR", "footR",
] as const;

/** Joint positions on a 100 by 100 stage, measured from the top left. */
export interface Pose {
  joints: Record<(typeof JOINTS)[number], [number, number]>;
  prop?: "chair" | "desk";
}
export type Poses = Record<string, Pose>;
