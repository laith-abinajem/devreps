import * as vscode from "vscode";
import { AREAS, Area, computeStats, Move, Outcome, Place, PLACES, Poses } from "./core";
import { Coach } from "./coach";
import { panelHtml } from "./panelHtml";
import { Energy, energyToday, soreAreas, Store } from "./store";

const GRAPH_DAYS = 26 * 7;

export interface PanelActions {
  setPlace(place: Place): void;
  setEnergy(energy: Energy): void;
  toggleSore(area: Area): void;
  moveNow(): void;
}

type Message = { type: string; value?: unknown };

export class Panel implements vscode.WebviewViewProvider {
  static readonly viewId = "devreps.panel";
  private view: vscode.WebviewView | undefined;
  private activeKey = 0;
  private startedAt = 0;
  private shownMove: Move | undefined;

  constructor(
    private readonly root: vscode.Uri,
    private readonly moves: readonly Move[],
    private readonly poses: Poses,
    private readonly store: Store,
    private readonly coach: Coach,
    private readonly actions: PanelActions,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const media = vscode.Uri.joinPath(this.root, "media");
    const asset = (name: string) => view.webview.asWebviewUri(vscode.Uri.joinPath(media, name)).toString();
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    view.webview.onDidReceiveMessage((message: Message) => this.receive(message));
    view.onDidChangeVisibility(() => this.refresh());
    view.onDidDispose(() => (this.view = undefined));
    view.webview.html = panelHtml({ script: asset("panel.js"), style: asset("panel.css"), source: view.webview.cspSource });
  }

  refresh(): void {
    const { current } = this.coach;
    const active = current?.phase === "active" ? current.move : undefined;
    if (active !== this.shownMove) {
      this.shownMove = active;
      this.startedAt = Date.now();
      this.activeKey++;
    }
    if (this.view?.visible !== true) return;
    const now = Date.now();
    const state = this.store.read();
    void this.view.webview.postMessage({
      current: current && {
        ...current,
        poses: current.move.poses.map((name) => this.poses[name]),
        key: this.activeKey,
        startedAt: this.startedAt,
      },
      stats: computeStats(state.history, this.moves, now, GRAPH_DAYS),
      areas: AREAS,
      place: state.place,
      energy: energyToday(state, now),
      sore: soreAreas(state, now),
      paused: state.pausedUntil > now,
    });
  }

  private receive({ type, value }: Message): void {
    switch (type) {
      case "ready":
        return this.refresh();
      case "start":
        return this.coach.start();
      case "later":
        return this.coach.later();
      case "moveNow":
        return this.actions.moveNow();
      case "answer":
        if (["done", "easy", "hard", "skipped"].includes(value as string)) this.coach.answer(value as Exclude<Outcome, "ignored">);
        return;
      case "place":
        if (PLACES.includes(value as Place)) this.actions.setPlace(value as Place);
        return;
      case "energy":
        if (value === "tired" || value === "fresh") this.actions.setEnergy(value);
        return;
      case "sore":
        if (AREAS.includes(value as Area)) this.actions.toggleSore(value as Area);
    }
  }
}
