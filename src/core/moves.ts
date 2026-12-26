import { AREAS, INTENSITIES, Move, PLACES } from "./types";

function isListOf(value: unknown, allowed: readonly unknown[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((item) => allowed.includes(item));
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Checks contributed move data and reports every problem at once. */
export function parseMoves(data: unknown): Move[] {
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
  });

  if (problems.length > 0) throw new Error(`Invalid moves:\n${problems.join("\n")}`);
  return data as Move[];
}
