import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Area, dayKey, Durations, HistoryEntry, Intensity, Place } from "./core";

const KEEP_DAYS = 366;
const DAY = 24 * 60 * 60 * 1000;

export type Energy = "tired" | "fresh";

export interface State {
  version: 1;
  /** Unset until the user first answers where they work. */
  place?: Place;
  placeDay?: string;
  injuries: Area[];
  /** Sore areas and the time each one ends. */
  sore: Partial<Record<Area, number>>;
  maxIntensity: Intensity;
  levelChangedAt: number;
  energy?: { day: string; value: Energy };
  pausedUntil: number;
  history: HistoryEntry[];
  durations: Durations;
}

const EMPTY: State = {
  version: 1, injuries: [], sore: {}, maxIntensity: 1, levelChangedAt: 0, pausedUntil: 0, history: [], durations: {},
};

/**
 * Keeps all data in one local file. Every access reads the file, because each
 * VS Code window runs its own copy of the extension.
 */
export class Store {
  constructor(
    private readonly file: string,
    private readonly onDamaged: (backup: string) => void,
  ) {}

  read(): State {
    if (!existsSync(this.file)) return structuredClone(EMPTY);
    const text = readFileSync(this.file, "utf8");
    let state: Partial<State> | null;
    try {
      state = JSON.parse(text) as Partial<State> | null;
    } catch {
      return this.setAside();
    }
    if (state?.version !== 1 || !Array.isArray(state.history)) return this.setAside();
    return { ...structuredClone(EMPTY), ...state };
  }

  update(change: (state: State) => Partial<State>, now: number): State {
    const state = this.read();
    const next = { ...state, ...change(state) };
    next.history = next.history.filter((entry) => entry.at > now - KEEP_DAYS * DAY);
    mkdirSync(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(next));
    renameSync(temporary, this.file);
    return next;
  }

  /** Keeps an unreadable file for the user and starts fresh. */
  private setAside(): State {
    const backup = `${this.file}.damaged-${Date.now()}`;
    renameSync(this.file, backup);
    this.onDamaged(backup);
    return structuredClone(EMPTY);
  }
}

export function soreAreas(state: State, now: number): Area[] {
  return (Object.entries(state.sore) as [Area, number][]).filter(([, until]) => until > now).map(([area]) => area);
}

export function energyToday(state: State, now: number): Energy | undefined {
  return state.energy?.day === dayKey(now) ? state.energy.value : undefined;
}
