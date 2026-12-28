import { readFileSync } from "node:fs";
import * as vscode from "vscode";
import { connect, disconnect, EVENTS_FOLDER, installHook, isConnected } from "./claude/connect";
import { Coach, CoachSettings, needsPlace } from "./coach";
import { AREAS, Area, dayKey, Intensity, parseMoves, parsePoses, parseQuietHours, Place } from "./core";
import { desktopTarget, showDesktop } from "./notify/desktop";
import { Panel } from "./panel";
import { connectClaudeSignal, connectCommits, connectSignals } from "./signals";
import { soreAreas, State, Store } from "./store";

const TICK = 30 * 1000;
const SORE_TIME = 7 * 24 * 60 * 60 * 1000;
const PAUSE_TIME = 60 * 60 * 1000;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const log = vscode.window.createOutputChannel("DevReps", { log: true });
  const load = (name: string): unknown =>
    JSON.parse(readFileSync(vscode.Uri.joinPath(context.extensionUri, "moves", name).fsPath, "utf8"));
  const poses = parsePoses(load("poses.json"));
  const moves = parseMoves(load("moves.json"), poses);

  const store = new Store(vscode.Uri.joinPath(context.globalStorageUri, "store.json").fsPath, (backup) => {
    void vscode.window.showWarningMessage(`DevReps could not read its data and started fresh. The old file is kept at ${backup}`);
  });
  const target = desktopTarget(process.platform, vscode.env.remoteName);
  let desktopFailed = false;
  let closeOffer: () => void = () => undefined;

  const coach: Coach = new Coach(moves, store, readSettings, {
    // VS Code hides a message with buttons after a few seconds, but keeps a progress message until it ends.
    offer: (move, reason, answer) => {
      const options = {
        location: vscode.ProgressLocation.Notification,
        title: `${reason}: ${move.name}, ${move.seconds} seconds? [Start](command:devreps.start) | [In\u00a010\u00a0minutes](command:devreps.later)`,
        cancellable: true,
      };
      void vscode.window.withProgress(options, (_progress, token) => {
        token.onCancellationRequested(() => answer("skip"));
        return new Promise<void>((resolve) => (closeOffer = resolve));
      });
    },
    desktop: (title, body) => {
      if (target === undefined || desktopFailed) return;
      showDesktop(target, title, body).catch((error: Error) => {
        desktopFailed = true;
        log.error(`Desktop notification failed: ${error.message}`);
        void vscode.window.showWarningMessage("DevReps cannot show desktop notifications on this system. See the DevReps output for the reason.");
      });
    },
    welcomeBack: (moved) => {
      void vscode.window.showInformationMessage("Welcome back. Did you move?", "Yes", "No").then((choice) => {
        if (choice === "Yes") moved();
      });
    },
    changed: () => {
      if (coach.current?.phase !== "offered") closeOffer();
      refresh();
    },
  }, {
    now: Date.now,
    after: (ms, run) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });

  const update = (change: (state: State) => Partial<State>) => {
    store.update(change, Date.now());
    refresh();
  };
  const setPlace = (place: Place) => update(() => ({ place, placeDay: dayKey(Date.now()) }));
  const showPanel = () => vscode.commands.executeCommand(`${Panel.viewId}.focus`);
  const moveNow = () => {
    if (coach.moveNow()) void showPanel();
    else void warnNoMoves();
  };

  const panel = new Panel(context.extensionUri, moves, poses, store, coach, {
    setPlace,
    setEnergy: (value) => update(() => ({ energy: { day: dayKey(Date.now()), value } })),
    toggleSore: (area) =>
      update((state) => {
        const now = Date.now();
        const { [area]: _toggled, ...others } = state.sore;
        return { sore: soreAreas(state, now).includes(area) ? others : { ...others, [area]: now + SORE_TIME } };
      }),
    moveNow,
  });
  const status = vscode.window.createStatusBarItem("devreps.place", vscode.StatusBarAlignment.Right, 50);
  status.name = "DevReps";
  status.command = "devreps.switchPlace";

  function refresh(): void {
    const { place, pausedUntil } = store.read();
    const paused = pausedUntil > Date.now();
    status.text = paused ? "$(debug-pause) DevReps" : place === "home" ? "$(home) Home" : place === "office" ? "$(briefcase) Office" : "$(person) DevReps";
    status.tooltip = "DevReps: click to switch between office and home";
    status.show();
    panel.refresh();
  }

  async function askPlace(): Promise<boolean> {
    const choice = await vscode.window.showInformationMessage("DevReps: where are you working today?", "Office", "Home");
    if (choice === undefined) return false;
    setPlace(choice === "Office" ? "office" : "home");
    return true;
  }

  async function setup(): Promise<void> {
    if (!(await askPlace())) return;
    const levels: (vscode.QuickPickItem & { level: Intensity })[] = [
      { label: "Light", description: "Stretches and easy moves", level: 1 },
      { label: "Medium", description: "Adds squats, lunges and planks", level: 2 },
      { label: "Hard", description: "Adds push-ups and jumping jacks", level: 3 },
    ];
    const level = await vscode.window.showQuickPick(levels, { title: "DevReps: how hard should moves be?" });
    if (level !== undefined) update(() => ({ maxIntensity: level.level, levelChangedAt: Date.now() }));
    await askInjuries();
  }

  async function askInjuries(): Promise<void> {
    const { injuries } = store.read();
    const choice = await vscode.window.showQuickPick(
      AREAS.map((area) => ({ label: area, picked: injuries.includes(area) })),
      { title: "DevReps: which areas hurt?", placeHolder: "Leave empty if nothing hurts. DevReps avoids what you tick.", canPickMany: true },
    );
    if (choice !== undefined) update(() => ({ injuries: choice.map(({ label }) => label as Area) }));
    if (!coach.hasMoves()) await warnNoMoves();
  }

  async function warnNoMoves(): Promise<void> {
    const change = "Change Areas";
    const choice = await vscode.window.showWarningMessage(
      "DevReps has no moves left to suggest. Too many areas are marked as hurt or sore.",
      change,
    );
    if (choice === change) await askInjuries();
  }

  async function changeClaude(connecting: boolean): Promise<void> {
    if (connecting) {
      const choice = await vscode.window.showInformationMessage(
        "Connect DevReps to Claude Code?",
        { modal: true, detail: "This adds hooks to your Claude Code settings that report when Claude starts and stops. Your prompts are not recorded. A backup of the settings is kept. Node.js must be installed." },
        "Connect",
      );
      if (choice !== "Connect") return;
    }
    try {
      if (connecting) {
        installHook(vscode.Uri.joinPath(context.extensionUri, "media", "claude-hook.js").fsPath);
        connect();
      } else disconnect();
    } catch (error) {
      void vscode.window.showErrorMessage(`DevReps did not change the Claude Code settings: ${(error as Error).message}`);
      return;
    }
    void vscode.window.showInformationMessage(
      connecting ? "Connected. New Claude Code sessions will report to DevReps." : "DevReps is disconnected from Claude Code.",
    );
  }

  const command = (name: string, run: () => unknown) => vscode.commands.registerCommand(`devreps.${name}`, run);
  const ticker = setInterval(() => {
    const { focused, active } = vscode.window.state;
    coach.presence(focused, active);
    coach.tick();
  }, TICK);

  context.subscriptions.push(
    log,
    status,
    new vscode.Disposable(() => clearInterval(ticker)),
    vscode.window.registerWebviewViewProvider(Panel.viewId, panel),
    command("moveNow", moveNow),
    command("start", () => {
      coach.start();
      void showPanel();
    }),
    command("later", () => coach.later()),
    command("openPanel", showPanel),
    command("setup", setup),
    command("switchPlace", () => {
      const { place } = store.read();
      return place === undefined ? setup() : setPlace(place === "home" ? "office" : "home");
    }),
    command("pause", () => update(({ pausedUntil }) => ({ pausedUntil: pausedUntil > Date.now() ? 0 : Date.now() + PAUSE_TIME }))),
    command("connectClaude", () => changeClaude(true)),
    command("disconnectClaude", () => changeClaude(false)),
    ...connectSignals(coach),
    connectClaudeSignal(coach, EVENTS_FOLDER, (error) => log.error(`Claude Code signal failed: ${error.message}`)),
  );
  coach.presence(vscode.window.state.focused, vscode.window.state.active);
  refresh();
  warnAboutQuietHours();
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("devreps.quietHours")) warnAboutQuietHours();
    }),
  );

  const state = store.read();
  if (state.place === undefined) void setup();
  else if (needsPlace(state, Date.now())) void askPlace();
  if (isClaudeConnected(log)) installHook(vscode.Uri.joinPath(context.extensionUri, "media", "claude-hook.js").fsPath);
  context.subscriptions.push(...(await connectCommits(coach)));
}

function isClaudeConnected(log: vscode.LogOutputChannel): boolean {
  try {
    return isConnected();
  } catch (error) {
    log.warn(`Claude Code settings are not readable: ${(error as Error).message}`);
    return false;
  }
}

function readSettings(): CoachSettings {
  const settings = vscode.workspace.getConfiguration("devreps");
  return {
    dailyLimit: settings.get("dailyLimit", 20),
    minGapMinutes: settings.get("minGapMinutes", 20),
    quietHours: settings.get<string[]>("quietHours", []).flatMap((text) => parseQuietHours(text) ?? []),
    desktopNotifications: settings.get("desktopNotifications", true),
    celebrate: settings.get("celebrate", true),
    remindEveryMinutes: settings.get("remindEveryMinutes", 20),
  };
}

function warnAboutQuietHours(): void {
  const bad = vscode.workspace.getConfiguration("devreps").get<string[]>("quietHours", []).filter((text) => parseQuietHours(text) === undefined);
  if (bad.length > 0) void vscode.window.showWarningMessage(`DevReps cannot read these quiet hours: ${bad.join(", ")}. Write them like 12:00-13:00.`);
}
