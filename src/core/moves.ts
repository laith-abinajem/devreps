import { AREAS, INTENSITIES, JOINTS, Move, PLACES, Poses } from "./types";

function isListOf(value: unknown, allowed: readonly unknown[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((item) => allowed.includes(item));
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Checks contributed move data and reports every problem at once. */
export function parseMoves(data: unknown, poses: Poses): Move[] {
  if (!Array.isArray(data)) throw new Error("Moves must be a list");
  const problems: string[] = [];
  const seen = new Set<string>();

  data.forEach((raw: unknown, index) => {
    if (typeof raw !== "object" || raw === null) {
      problems.push(`move ${index}: must be an object`);
      return;
    }
    const move = raw as Record<string, unknown>;
    const label = isText(move.id) ? move.id : `move ${index}`;
    const check = (ok: boolean, message: string) => {
      if (!ok) problems.push(`${label}: ${message}`);
    };
    check(isText(move.id) && /^[a-z0-9-]+$/.test(move.id), "id must use lowercase letters, digits and dashes");
    check(!seen.has(label), "id is used twice");
    seen.add(label);
    check(isText(move.name), "name is missing");
    check(isListOf(move.places, PLACES), `places must be from: ${PLACES.join(", ")}`);
    check(isListOf(move.areas, AREAS), `areas must be from: ${AREAS.join(", ")}`);
    check(
      typeof move.seconds === "number" && move.seconds >= 10 && move.seconds <= 600,
      "seconds must be from 10 to 600",
    );
    check((INTENSITIES as readonly unknown[]).includes(move.intensity), "intensity must be 1, 2 or 3");
    check(Array.isArray(move.steps) && move.steps.length > 0 && move.steps.every(isText), "steps are missing");
    check(
      Array.isArray(move.poses) && move.poses.length === 2 && move.poses.every((pose) => isText(pose) && Object.hasOwn(poses, pose)),
      "poses must be two names from poses.json",
    );
    check(typeof move.tempo === "number" && move.tempo >= 0.3 && move.tempo <= 10, "tempo must be from 0.3 to 10");
  });

  if (problems.length > 0) throw new Error(`Invalid moves:\n${problems.join("\n")}`);
  return data as Move[];
}

/** Checks contributed pose data and reports every problem at once. */
export function parsePoses(data: unknown): Poses {
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("Poses must be an object");
  const onStage = (value: unknown) => typeof value === "number" && value >= 0 && value <= 100;
  const problems: string[] = [];
  for (const [name, raw] of Object.entries(data)) {
    const pose = raw as { joints?: Record<string, unknown>; prop?: unknown } | null;
    for (const joint of JOINTS) {
      const point = pose?.joints?.[joint];
      if (!Array.isArray(point) || point.length !== 2 || !point.every(onStage)) {
        problems.push(`${name}: ${joint} must be two numbers from 0 to 100`);
      }
    }
    if (![undefined, "chair", "desk"].includes(pose?.prop as string | undefined)) problems.push(`${name}: prop must be chair or desk`);
  }
  if (problems.length > 0) throw new Error(`Invalid poses:\n${problems.join("\n")}`);
  return data as Poses;
}
