import { existsSync, FSWatcher, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, watch } from "node:fs";
import { isAbsolute, join, relative } from "node:path";

const DAY = 24 * 60 * 60 * 1000;

export interface ClaudeEvent {
  session: string;
  state: "start" | "stop";
  cwd: string;
  at: number;
}

export function isInside(folder: string, path: string): boolean {
  const steps = relative(folder, path);
  return steps === "" || (!isAbsolute(steps) && steps.split(/[\\/]/)[0] !== "..");
}

/** Reports the events the Claude Code hook writes, each one once. */
export function watchClaude(folder: string, onEvent: (event: ClaudeEvent) => void, onError: (error: Error) => void): FSWatcher {
  mkdirSync(folder, { recursive: true });
  const seen = new Map<string, number>();
  const openedAt = Date.now();
  for (const name of readdirSync(folder)) {
    const file = join(folder, name);
    if (openedAt - statSync(file).mtimeMs > DAY) unlinkSync(file);
  }

  const watcher = watch(folder, (_type, name) => {
    if (name === null || !name.endsWith(".json")) return;
    const file = join(folder, name);
    if (!existsSync(file)) return;
    try {
      const event = JSON.parse(readFileSync(file, "utf8")) as Omit<ClaudeEvent, "session">;
      const session = name.slice(0, -".json".length);
      if (event.at < openedAt || seen.get(session) === event.at) return;
      seen.set(session, event.at);
      onEvent({ ...event, session });
    } catch (error) {
      onError(error as Error);
    }
  });
  watcher.on("error", onError);
  return watcher;
}
