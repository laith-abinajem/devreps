import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ClaudeSettings, hasHooks, parseSettings, withHooks, withoutHooks } from "./settings";

export const DEVREPS_FOLDER = join(homedir(), ".devreps");
export const EVENTS_FOLDER = join(DEVREPS_FOLDER, "claude");
const SETTINGS_FILE = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "settings.json");
const HOOK_FOLDER = DEVREPS_FOLDER.replaceAll("\\", "/");

const read = (): ClaudeSettings => (existsSync(SETTINGS_FILE) ? parseSettings(readFileSync(SETTINGS_FILE, "utf8")) : {});

function write(settings: ClaudeSettings): void {
  mkdirSync(dirname(SETTINGS_FILE), { recursive: true });
  if (existsSync(SETTINGS_FILE)) copyFileSync(SETTINGS_FILE, `${SETTINGS_FILE}.devreps-backup`);
  writeFileSync(SETTINGS_FILE, `${JSON.stringify(settings, null, 2)}\n`);
}

/** The hook script lives outside the extension, whose folder changes with each version. */
export function installHook(source: string): void {
  mkdirSync(DEVREPS_FOLDER, { recursive: true });
  copyFileSync(source, join(DEVREPS_FOLDER, "claude-hook.js"));
}

export const isConnected = (): boolean => hasHooks(read(), HOOK_FOLDER);
export const connect = (): void => write(withHooks(read(), HOOK_FOLDER));
export const disconnect = (): void => write(withoutHooks(read(), HOOK_FOLDER));
