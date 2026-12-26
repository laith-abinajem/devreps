const EVENTS = { UserPromptSubmit: "start", Stop: "stop", Notification: "stop", SessionEnd: "stop" } as const;
const SCRIPT = "claude-hook.js";

interface HookGroup {
  matcher?: string;
  hooks: { type: string; command?: string; timeout?: number }[];
}
export type ClaudeSettings = Record<string, unknown> & { hooks?: Record<string, HookGroup[]> };

export function parseSettings(text: string): ClaudeSettings {
  const value: unknown = text.trim() === "" ? {} : JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("the file is not a JSON object");
  return value as ClaudeSettings;
}

const isOurs = (command: string | undefined, folder: string) => command?.includes(`${folder}/${SCRIPT}`) ?? false;

/** Removes only the DevReps hooks and leaves every other setting as it was. */
export function withoutHooks(settings: ClaudeSettings, folder: string): ClaudeSettings {
  if (settings.hooks === undefined) return settings;
  const hooks: Record<string, HookGroup[]> = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    const kept = groups
      .map((group) => ({ ...group, hooks: group.hooks.filter((hook) => !isOurs(hook.command, folder)) }))
      .filter((group, index) => group.hooks.length > 0 || groups[index]?.hooks.length === 0);
    if (kept.length > 0 || groups.length === 0) hooks[event] = kept;
  }
  const { hooks: _removed, ...rest } = settings;
  return Object.keys(hooks).length > 0 ? { ...rest, hooks } : rest;
}

/** Adds the DevReps hooks. The folder uses forward slashes on every system. */
export function withHooks(settings: ClaudeSettings, folder: string): ClaudeSettings {
  const clean = withoutHooks(settings, folder);
  const hooks: Record<string, HookGroup[]> = { ...clean.hooks };
  for (const [event, state] of Object.entries(EVENTS)) {
    const command = `node "${folder}/${SCRIPT}" ${state}`;
    hooks[event] = [...(hooks[event] ?? []), { hooks: [{ type: "command", command, timeout: 10 }] }];
  }
  return { ...clean, hooks };
}

export function hasHooks(settings: ClaudeSettings, folder: string): boolean {
  return Object.values(settings.hooks ?? {}).some((groups) =>
    groups.some((group) => group.hooks.some((hook) => isOurs(hook.command, folder))),
  );
}
