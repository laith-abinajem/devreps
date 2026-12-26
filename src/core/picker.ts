import { Area, HistoryEntry, Move, Profile } from "./types";

const HOUR = 60 * 60 * 1000;
const REST_HOURS = 24;

export interface PickContext {
  profile: Profile;
  /** How long the current wait is expected to last. */
  waitSeconds: number;
  /** Areas that need attention now, such as the wrists after long typing. */
  favor: readonly Area[];
  history: readonly HistoryEntry[];
  now: number;
}

export const wasPerformed = (entry: HistoryEntry) =>
  entry.outcome === "done" || entry.outcome === "easy" || entry.outcome === "hard";

export function isAllowed(move: Move, { profile, waitSeconds }: PickContext): boolean {
  return (
    move.places.includes(profile.place) &&
    move.seconds <= waitSeconds &&
    move.intensity <= profile.maxIntensity &&
    !move.areas.some((area) => profile.injuries.includes(area))
  );
}

/** Higher means a better suggestion. Always above zero for an allowed move. */
export function score(move: Move, context: PickContext, moves: readonly Move[]): number {
  const areasById = new Map(moves.map((m) => [m.id, m.areas]));

  const restPerArea = move.areas.map((area) => {
    const last = Math.max(
      -Infinity,
      ...context.history
        .filter((entry) => wasPerformed(entry) && areasById.get(entry.moveId)?.includes(area))
        .map((entry) => entry.at),
    );
    return Math.min((context.now - last) / HOUR, REST_HOURS) / REST_HOURS;
  });
  const rest = restPerArea.reduce((sum, value) => sum + value, 0) / restPerArea.length;

  const answers = context.history.filter((entry) => entry.moveId === move.id && entry.outcome !== "ignored");
  const skips = answers.filter((entry) => entry.outcome === "skipped").length;
  // The added constants keep one early skip from burying a move.
  const liking = (answers.length - skips + 2) / (answers.length + 2);

  const need = move.areas.some((area) => context.favor.includes(area)) ? 3 : 1;
  const fit = 0.5 + 0.5 * Math.min(move.seconds / context.waitSeconds, 1);

  return (0.1 + rest) * liking * need * fit;
}

/** Picks a move by weighted chance, or undefined when nothing fits. */
export function pickMove(
  moves: readonly Move[],
  context: PickContext,
  random: () => number = Math.random,
): Move | undefined {
  const allowed = moves.filter((move) => isAllowed(move, context));
  const lastId = context.history.reduce<HistoryEntry | undefined>(
    (latest, entry) => (latest === undefined || entry.at >= latest.at ? entry : latest),
    undefined,
  )?.moveId;
  const fresh = allowed.filter((move) => move.id !== lastId);
  const pool = fresh.length > 0 ? fresh : allowed;

  const scores = pool.map((move) => score(move, context, moves));
  let target = random() * scores.reduce((sum, value) => sum + value, 0);
  for (const [index, move] of pool.entries()) {
    target -= scores[index] ?? 0;
    if (target < 0) return move;
  }
  return pool.at(-1);
}
