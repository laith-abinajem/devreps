import { createHash } from "node:crypto";
import * as vscode from "vscode";
import { isInside, watchClaude } from "./claude/watcher";
import { Activity, Coach } from "./coach";
import { classifyCommand, isEndless } from "./core";

const LONGEST_SESSION = 30 * 60 * 1000;

/** Commands can hold secrets, so only a hash of them is ever stored. */
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

function taskActivity(execution: vscode.TaskExecution, id: string): Activity | undefined {
  const { task } = execution;
  if (task.isBackground || isEndless(task.name)) return undefined;
  const kind =
    task.group?.id === vscode.TaskGroup.Test.id ? "test"
    : task.group?.id === vscode.TaskGroup.Build.id ? "build"
    : classifyCommand(`npm ${task.name}`) ?? "task";
  return { id, key: hash(`task:${task.source}:${task.name}`), kind };
}

/** Assigns one id per running object, since VS Code passes the same object to start and end events. */
class Ids<T extends object> {
  private readonly ids = new WeakMap<T, string>();
  private next = 0;
  constructor(private readonly prefix: string) {}
  of(item: T): string {
    const id = this.ids.get(item) ?? `${this.prefix}:${this.next++}`;
    this.ids.set(item, id);
    return id;
  }
}

export function connectSignals(coach: Coach): vscode.Disposable[] {
  const tasks = new Ids<vscode.TaskExecution>("task");
  const commands = new Ids<vscode.TerminalShellExecution>("command");
  let debugSessions = 0;

  return [
    vscode.tasks.onDidStartTaskProcess(({ execution }) => {
      const activity = taskActivity(execution, tasks.of(execution));
      if (activity !== undefined) coach.started(activity);
    }),
    vscode.tasks.onDidEndTaskProcess(({ execution, exitCode }) => {
      coach.ended(tasks.of(execution), exitCode === undefined ? undefined : exitCode === 0);
    }),
    // Ends tasks that were stopped before their process reported an exit code.
    vscode.tasks.onDidEndTask(({ execution }) => coach.forget(tasks.of(execution))),

    vscode.window.onDidStartTerminalShellExecution(({ execution }) => {
      const kind = classifyCommand(execution.commandLine.value);
      if (kind === undefined) return;
      const key = hash(`command:${execution.cwd?.toString() ?? ""}:${execution.commandLine.value}`);
      coach.started({ id: commands.of(execution), key, kind });
    }),
    vscode.window.onDidEndTerminalShellExecution(({ execution, exitCode }) => {
      coach.ended(commands.of(execution), exitCode === undefined ? undefined : exitCode === 0);
    }),

    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      // An AI edit or a paste changes many characters at once; a key press changes one or two.
      const typed = contentChanges.length > 0 && contentChanges.every((change) => change.text.length <= 2);
      if (typed && document === vscode.window.activeTextEditor?.document) coach.session.key(Date.now());
    }),
    vscode.debug.onDidStartDebugSession(() => {
      debugSessions++;
      coach.session.debugStarted(Date.now());
    }),
    vscode.debug.onDidTerminateDebugSession(() => {
      debugSessions = Math.max(0, debugSessions - 1);
      if (debugSessions === 0) coach.session.debugEnded();
    }),
    vscode.window.onDidChangeWindowState(({ focused, active }) => coach.presence(focused, active)),
  ];
}

export function connectClaudeSignal(coach: Coach, folder: string, onError: (error: Error) => void): vscode.Disposable {
  const timers = new Map<string, NodeJS.Timeout>();
  const watcher = watchClaude(
    folder,
    ({ session, state, cwd }) => {
      if (!(vscode.workspace.workspaceFolders ?? []).some(({ uri }) => isInside(uri.fsPath, cwd))) return;
      const id = `claude:${session}`;
      clearTimeout(timers.get(session));
      timers.delete(session);
      if (state === "stop") return coach.ended(id, undefined);
      coach.started({ id, key: "claude", kind: "agent" });
      // Claude Code reports no end when the user interrupts it.
      timers.set(session, setTimeout(() => coach.forget(id), LONGEST_SESSION));
    },
    onError,
  );
  return new vscode.Disposable(() => {
    watcher.close();
    for (const timer of timers.values()) clearTimeout(timer);
  });
}

interface GitRepository { onDidCommit: vscode.Event<void> }
interface GitApi { repositories: GitRepository[]; onDidOpenRepository: vscode.Event<GitRepository> }

/** Celebrates commits made from VS Code's own source control view. */
export async function connectCommits(coach: Coach): Promise<vscode.Disposable[]> {
  const extension = vscode.extensions.getExtension<{ enabled: boolean; getAPI(version: 1): GitApi }>("vscode.git");
  if (extension === undefined) return [];
  const git = await extension.activate();
  if (!git.enabled) return [];
  const api = git.getAPI(1);
  const disposables: vscode.Disposable[] = [];
  const follow = (repository: GitRepository) => {
    disposables.push(repository.onDidCommit(() => coach.celebrate("Commit landed")));
  };
  api.repositories.forEach(follow);
  disposables.push(api.onDidOpenRepository(follow));
  return disposables;
}
