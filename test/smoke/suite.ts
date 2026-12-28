import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";

const STEP_LIMIT = 60_000;

async function until<T>(what: string, check: () => T | undefined): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = check();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${what}`);
}

/** Names the step in the log, so a step that never ends can be found. */
async function step<T>(name: string, run: () => Thenable<T>): Promise<T> {
  console.log(`Smoke test: ${name}`);
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out: ${name}`)), STEP_LIMIT);
  });
  try {
    return await Promise.race([run(), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs inside a real VS Code. */
export async function run(): Promise<void> {
  const extension = vscode.extensions.getExtension("laith-abinajem.devreps");
  assert.ok(extension, "the extension is installed");
  void extension.activate();
  await step("activate", () => until("activation", () => (extension.isActive ? true : undefined)));

  const commands = await step("list commands", () => vscode.commands.getCommands(true));
  const declared = (extension.packageJSON as { contributes: { commands: { command: string }[] } }).contributes.commands;
  for (const { command } of declared) assert.ok(commands.includes(command), `${command} is registered`);

  await step("start a move", () => vscode.commands.executeCommand("devreps.moveNow"));

  const workspace = vscode.workspace.workspaceFolders?.[0];
  assert.ok(workspace, "a workspace is open");
  const task = new vscode.Task({ type: "shell" }, workspace, "unit tests", "smoke", new vscode.ShellExecution("echo ok"));
  await step("run a task", () => vscode.tasks.executeTask(task));
  const userData = process.env.DEVREPS_USER_DATA;
  assert.ok(userData, "the data folder is known");
  const file = join(userData, "User/globalStorage/laith-abinajem.devreps/store.json");
  const durations = await until("the task's duration is stored", () => {
    if (!existsSync(file)) return undefined;
    const stored = (JSON.parse(readFileSync(file, "utf8")) as { durations: Record<string, number[]> }).durations;
    return Object.keys(stored).length > 0 ? stored : undefined;
  });
  assert.ok(Object.keys(durations).every((key) => /^[0-9a-f]{16}$/.test(key)), "keys are hashes");
  console.log("Smoke test passed");
}
